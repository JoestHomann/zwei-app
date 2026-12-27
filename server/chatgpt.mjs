import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import { HttpError } from "./validation.mjs";

// Uses the ChatGPT plan of a person who connected it with scripts/chatgpt.mjs.
// https://developers.openai.com/siwc/token-sharing-open-source
export const issuer = "https://auth.openai.com";
export const tokenUrl = `${issuer}/api/accounts/oauth/token`;
export const resource = "https://api.openai.com/v1";
export const planScope = "chatgpt.tokens.use.direct";
const revokedErrors = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
]);
const key = (account) => account.trim().toLowerCase();

// Tokens stay in one protected file outside the database, so that neither
// backups nor exports contain them.
export function connectionFile(path) {
  const read = () => {
    let content;
    try {
      content = readFileSync(path, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      return { hostId: `urn:uuid:${randomUUID()}`, connections: {} };
    }
    return JSON.parse(content);
  };
  const write = (data) => {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const next = `${path}.${process.pid}.tmp`;
    try {
      writeFileSync(next, JSON.stringify(data, null, 2) + "\n", {
        mode: 0o600,
      });
      renameSync(next, path);
    } catch (error) {
      rmSync(next, { force: true });
      throw error;
    }
  };
  return {
    // Identifies this computer or server and must stay the same.
    hostId() {
      const data = read();
      write(data);
      return data.hostId;
    },
    accounts: () => Object.keys(read().connections),
    get: (account) => read().connections[key(account)] ?? null,
    set(account, connection) {
      const data = read();
      if (connection) data.connections[key(account)] = connection;
      else delete data.connections[key(account)];
      write(data);
    },
  };
}

const form = (values) => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(values).toString(),
  signal: AbortSignal.timeout(10000),
});
const errorCode = (body) =>
  typeof body?.error === "string" ? body.error : (body?.error?.code ?? "");

// Tells OpenAI to end a connection. Returns whether that was confirmed.
export async function revoke(connection, fetcher = fetch) {
  try {
    const discovery = await fetcher(
      `${issuer}/.well-known/openid-configuration`,
      { signal: AbortSignal.timeout(10000) },
    );
    const { revocation_endpoint: endpoint } = await discovery.json();
    if (new URL(endpoint).origin !== issuer) return false;
    const response = await fetcher(
      endpoint,
      form({
        token: connection.refreshToken,
        token_type_hint: "refresh_token",
        client_id: connection.clientId,
      }),
    );
    return response.ok;
  } catch {
    return false;
  }
}

const unavailable = () =>
  new HttpError(
    503,
    "ChatGPT is not available right now. Please try again later.",
  );
const disconnected = () =>
  new HttpError(
    409,
    "Your ChatGPT connection has ended. Connect it again as described in Profile.",
  );

function planError(status, body) {
  const code = errorCode(body);
  if (code === "subscription_sharing_usage_limit_exceeded" || status === 429)
    return new HttpError(
      429,
      "Your ChatGPT plan has reached its usage limit. You can check it in your ChatGPT settings.",
    );
  if (code === "subscription_sharing_user_not_eligible")
    return new HttpError(
      403,
      "Your ChatGPT plan cannot be used in other apps. Plus or Pro is required.",
    );
  return unavailable();
}

// Collects the text of a streamed answer. Only a completed answer counts.
export async function readStream(body) {
  const decoder = new TextDecoder();
  let buffer = "",
    text = "",
    completed = false;
  const handle = (block) => {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data || data === "[DONE]") return;
    const event = JSON.parse(data);
    if (event.type === "response.output_text.delta") text += event.delta;
    else if (event.type === "response.completed") completed = true;
    else if (event.type === "response.failed")
      throw planError(0, event.response);
    else if (event.type === "error" || event.type === "response.incomplete")
      throw planError(0, event);
  };
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true }).replace(/\r/g, "");
    for (let end; (end = buffer.indexOf("\n\n")) >= 0; ) {
      handle(buffer.slice(0, end));
      buffer = buffer.slice(end + 2);
    }
    if (text.length > 100000) throw unavailable();
  }
  if (buffer.trim()) handle(buffer);
  if (!completed) throw unavailable();
  return text;
}

export function createChatGpt({
  path,
  model = null,
  fetcher = fetch,
  now = Date.now,
}) {
  const file = connectionFile(path);
  const refreshing = new Map();
  const models = new Map();

  async function refresh(account, connection) {
    let response, body;
    try {
      response = await fetcher(
        tokenUrl,
        form({
          grant_type: "refresh_token",
          client_id: connection.clientId,
          refresh_token: connection.refreshToken,
          resource,
        }),
      );
      body = await response.json();
    } catch {
      throw unavailable();
    }
    if (!response.ok) {
      if (!revokedErrors.has(errorCode(body))) throw unavailable();
      // Another connection may have been imported in the meantime.
      if (file.get(account)?.refreshToken === connection.refreshToken)
        file.set(account, null);
      throw disconnected();
    }
    const next = {
      ...connection,
      accessToken: body.access_token,
      refreshToken: body.refresh_token ?? connection.refreshToken,
      idToken: body.id_token ?? connection.idToken,
      scopes: body.scope ?? connection.scopes,
      expiresAt: now() + body.expires_in * 1000,
    };
    if (file.get(account)?.refreshToken === connection.refreshToken)
      file.set(account, next);
    return next;
  }
  // A refresh token works once, so parallel requests share one refresh.
  async function current(account) {
    const connection = file.get(account);
    if (!connection) throw disconnected();
    if (connection.expiresAt - now() > 300000) return connection;
    const id = key(account);
    if (!refreshing.has(id))
      refreshing.set(
        id,
        refresh(account, connection).finally(() => refreshing.delete(id)),
      );
    return refreshing.get(id);
  }
  async function call(connection, route, options = {}) {
    try {
      return await fetcher(resource + route, {
        ...options,
        headers: {
          Authorization: `Bearer ${connection.accessToken}`,
          ...options.headers,
        },
        signal: AbortSignal.timeout(75000),
      });
    } catch {
      throw unavailable();
    }
  }
  async function chooseModel(connection) {
    if (model) return model;
    const known = models.get(connection.clientId);
    if (known && now() - known.at < 3600000) return known.slug;
    const response = await call(connection, "/models");
    const body = await response.json().catch(() => null);
    if (!response.ok) throw planError(response.status, body);
    const slug = body?.models?.find((m) => m.visibility === "list")?.slug;
    if (!slug) throw unavailable();
    models.set(connection.clientId, { slug, at: now() });
    return slug;
  }
  return {
    status(account) {
      const connection = file.get(account);
      return {
        connected: Boolean(connection),
        email: connection?.email ?? null,
      };
    },
    // Sends one question with an image and returns the text of the answer.
    async ask(account, { instructions, prompt, image, format }) {
      const connection = await current(account);
      if (!connection.scopes.split(" ").includes(planScope))
        throw planError(403, {
          error: { code: "subscription_sharing_user_not_eligible" },
        });
      const chosen = await chooseModel(connection);
      const send = (extra) =>
        call(connection, "/responses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: chosen,
            store: false,
            stream: true,
            instructions,
            input: [
              {
                role: "user",
                content: [
                  { type: "input_text", text: prompt },
                  { type: "input_image", image_url: image, detail: "high" },
                ],
              },
            ],
            ...extra,
          }),
        });
      let response = await send({ text: { format } });
      let problem = response.ok
        ? null
        : await response.json().catch(() => null);
      // The instructions describe the format as well, for plans without schema support.
      if (
        errorCode(problem) === "subscription_sharing_unsupported_capability" &&
        String(problem.error.param).startsWith("text")
      ) {
        response = await send({});
        problem = response.ok ? null : await response.json().catch(() => null);
      }
      if (!response.ok) {
        console.error(
          "ChatGPT request failed",
          response.status,
          errorCode(problem),
        );
        throw planError(response.status, problem);
      }
      try {
        return await readStream(response.body);
      } catch (error) {
        throw error instanceof HttpError ? error : unavailable();
      }
    },
    async disconnect(account) {
      const connection = file.get(account);
      if (!connection) return { confirmed: true };
      const confirmed = await revoke(connection, fetcher);
      if (file.get(account)?.clientId === connection.clientId)
        file.set(account, null);
      return { confirmed };
    },
  };
}
