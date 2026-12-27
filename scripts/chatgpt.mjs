// Connects a ChatGPT plan for meal photos. See docs/CHATGPT.md.
import {
  createHash,
  createPublicKey,
  randomBytes,
  verify as verifySignature,
} from "node:crypto";
import http from "node:http";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  connectionFile,
  createChatGpt,
  issuer,
  planScope,
  resource,
  tokenUrl,
} from "../server/chatgpt.mjs";

const port = 1455;
const redirect = `http://127.0.0.1:${port}/auth/callback`;
const base64url = (bytes) => bytes.toString("base64url");
export const localFile = join(homedir(), ".config", "zwei", "chatgpt.json");
export const previewFile = join(
  homedir(),
  ".config",
  "zwei",
  "chatgpt-preview.json",
);

export function authorizationUrl({ hostId, state, nonce, verifier }) {
  const url = new URL(`${issuer}/api/accounts/authorize`);
  url.search = new URLSearchParams({
    // Every connection registers its own client, which OpenAI returns afterwards.
    client_id: "dynamic_agent_client",
    agent_name_hint: "ZWEI",
    ext_agent_host_id: hostId,
    response_type: "code",
    redirect_uri: redirect,
    scope: `openid profile email offline_access resource.invoke ${planScope}`,
    resource,
    state,
    nonce,
    code_challenge_method: "S256",
    code_challenge: base64url(createHash("sha256").update(verifier).digest()),
  }).toString();
  return url.href;
}

export function verifyIdToken(token, { keys, clientId, nonce, now }) {
  const [head, body, signature] = token.split(".");
  const decode = (part) =>
    JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  const { alg, kid } = decode(head);
  const jwk = keys.find((candidate) => candidate.kid === kid);
  const claims = decode(body);
  const key = jwk && createPublicKey({ key: jwk, format: "jwk" });
  const valid =
    key &&
    ["RS256", "ES256"].includes(alg) &&
    verifySignature(
      "sha256",
      Buffer.from(`${head}.${body}`),
      alg === "ES256" ? { key, dsaEncoding: "ieee-p1363" } : key,
      Buffer.from(signature, "base64url"),
    );
  if (
    !valid ||
    claims.iss !== issuer ||
    ![claims.aud].flat().includes(clientId) ||
    claims.exp * 1000 <= now ||
    claims.nonce !== nonce ||
    !claims.sub
  )
    throw new Error("OpenAI's sign-in response could not be verified.");
  return claims;
}

function openBrowser(url) {
  const [command, args] =
    process.platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  spawn(command, args, { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
}

// Waits for the browser to return from OpenAI.
function waitForCallback(state, onReady) {
  return new Promise((done, failed) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, redirect);
      if (url.pathname !== "/auth/callback") {
        res.writeHead(404);
        return res.end();
      }
      const query = url.searchParams;
      const ok =
        query.get("state") === state &&
        query.get("code") &&
        query.get("client_id");
      res.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8",
        Connection: "close",
      });
      res.end(
        ok
          ? "ZWEI received the sign-in. You can close this page."
          : "The sign-in was not completed. You can close this page.",
      );
      // An unrelated request must not end the sign-in.
      if (query.get("state") !== state) return;
      clearTimeout(timer);
      server.close();
      if (ok)
        done({ code: query.get("code"), clientId: query.get("client_id") });
      else failed(new Error("The sign-in was cancelled or is incomplete."));
    });
    const timer = setTimeout(() => {
      server.close();
      failed(new Error("The sign-in took too long. Please try again."));
    }, 600000);
    server.once("error", (error) => {
      clearTimeout(timer);
      failed(
        error.code === "EADDRINUSE"
          ? new Error(`Port ${port} is in use. Close the other sign-in first.`)
          : error,
      );
    });
    server.listen(port, "127.0.0.1", onReady);
  });
}

export async function connect({
  account,
  path,
  open = openBrowser,
  fetcher = fetch,
  log = console.log,
}) {
  const file = connectionFile(path);
  const state = base64url(randomBytes(32)),
    nonce = base64url(randomBytes(32)),
    verifier = base64url(randomBytes(48));
  const url = authorizationUrl({
    hostId: file.hostId(),
    state,
    nonce,
    verifier,
  });
  const { code, clientId } = await waitForCallback(state, () => {
    log("Continue with ChatGPT in your browser. If it does not open, visit:");
    log(url);
    open(url);
  });
  const response = await fetcher(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: redirect,
      resource,
    }).toString(),
  });
  if (!response.ok)
    throw new Error(`OpenAI rejected the sign-in (${response.status}).`);
  const tokens = await response.json();
  const { keys } = await (
    await fetcher(`${issuer}/.well-known/jwks.json`)
  ).json();
  const claims = verifyIdToken(tokens.id_token, {
    keys,
    clientId,
    nonce,
    now: Date.now(),
  });
  const scopes = tokens.scope ?? "";
  if (!scopes.split(" ").includes(planScope) || !tokens.refresh_token)
    throw new Error(
      "The use of your ChatGPT plan was not allowed. Plus or Pro is required.",
    );
  file.set(account, {
    clientId,
    subject: claims.sub,
    email: claims.email ?? null,
    idToken: tokens.id_token,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    scopes,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  });
}

const usage = `Usage:
  npm run chatgpt -- connect <ZWEI email>    Sign in on this computer
  npm run chatgpt -- connect --preview       Sign in for the local preview (Alex)
  npm run -s chatgpt -- export <ZWEI email>  Hand the connection over (pipe only)
  node scripts/chatgpt.mjs import            Receive a connection on the server
  node scripts/chatgpt.mjs disconnect <ZWEI email>`;

async function main([command, account]) {
  const serverFile = process.env.ZWEI_CHATGPT_FILE;
  const path = resolve(serverFile ?? localFile);
  if (command === "connect" && account) {
    const preview = account === "--preview";
    await connect({
      account: preview ? "alex@zwei.test" : account,
      path: preview ? previewFile : path,
    });
    console.log(
      "You're using your ChatGPT plan. Meal photos in ZWEI count towards it. Manage usage: https://chatgpt.com/settings/usage",
    );
    if (preview) console.log("Reload the preview to use it.");
    else if (!serverFile)
      console.log(
        "Now hand it over to your server as described in docs/CHATGPT.md.",
      );
  } else if (command === "export" && account) {
    if (process.stdout.isTTY)
      throw new Error("Pipe the export to your server. It contains secrets.");
    const file = connectionFile(path);
    const connection = file.get(account);
    if (!connection) throw new Error("Connect this account first.");
    process.stdout.write(JSON.stringify({ account, connection }));
    // A refresh token works in one place only.
    file.set(account, null);
  } else if (command === "import") {
    if (!serverFile) throw new Error("Set ZWEI_CHATGPT_FILE on the server.");
    let input = "";
    for await (const chunk of process.stdin) input += chunk;
    const value = JSON.parse(input.replace(/^\uFEFF/, ""));
    if (!value.account || !value.connection?.refreshToken)
      throw new Error("The connection is incomplete. Connect again.");
    connectionFile(path).set(value.account, value.connection);
    console.log("ChatGPT is connected.");
  } else if (command === "disconnect" && account) {
    const { confirmed } = await createChatGpt({ path }).disconnect(account);
    console.log(
      confirmed
        ? "ChatGPT is disconnected."
        : "Removed here, but OpenAI did not confirm it. Also disconnect ZWEI in your ChatGPT settings.",
    );
  } else {
    console.log(usage);
    process.exitCode = 1;
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
