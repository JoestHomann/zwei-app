import http from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, relative, extname, sep, dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isIP } from "node:net";
import { openStore, HttpError } from "./store.mjs";
import { sessionDays } from "./accounts.mjs";
import { deviceDays } from "./sign-ins.mjs";
import { versionedFiles, versionPlaceholder, webVersion } from "./release.mjs";
import { createProductSource } from "./nutrition.mjs";
import { createTileSource } from "./tiles.mjs";
import { createChatGpt } from "./chatgpt.mjs";
import { importPath } from "./imports.mjs";
import { createPush, pushKeys } from "./push.mjs";
import { createMealPhoto } from "./meal-photo.mjs";
import { reportProblem } from "./problems.mjs";
import { openWatch } from "./watch.mjs";
import { acceptedPhotos, maxPhotoLength } from "./photos.mjs";
import {
  accountMessage,
  createSmtpMailer,
  trustedMailOrigin,
} from "./mail.mjs";

const cookieName = "zwei_session";
const deviceCookieName = "zwei_device";
const webDefault = fileURLToPath(new URL("../web/", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};
const fail = (status, message) => {
  throw new HttpError(status, message);
};
async function readJson(req, limit = 16384) {
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] ?? ""))
    fail(415, "Expected JSON");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail(413, "Request too large");
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail(400, "Invalid JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    fail(400, "Expected a JSON object");
  return body;
}
// An IPv6 connection usually owns a whole /64 network and can change its address within
// it at will, so authentication limits count the network instead of the address.
export function clientNetwork(address) {
  if (isIP(address) !== 6) return address;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1];
  const [start, end] = address
    .split("%")[0]
    .split("::")
    .map((part) => (part ? part.split(":") : []));
  const groups = end
    ? [
        ...start,
        ...Array(Math.max(0, 8 - start.length - end.length)).fill("0"),
        ...end,
      ]
    : start;
  return (
    groups
      .slice(0, 4)
      .map((group) => parseInt(group, 16).toString(16))
      .join(":") + "::/64"
  );
}
function requestPath(req) {
  try {
    return decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    fail(400, "Invalid address");
  }
}
function readCookie(req, name) {
  return (req.headers.cookie ?? "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(name + "="))
    ?.slice(name.length + 1);
}
const sessionToken = (req) => readCookie(req, cookieName);
const clientOf = (req) => ({
  device: readCookie(req, deviceCookieName),
  userAgent: req.headers["user-agent"],
});
// Recognizes the device at the next sign-in. It gives no access and survives signing out.
function setDevice(res, key, production) {
  res.appendHeader(
    "Set-Cookie",
    `${deviceCookieName}=${key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${deviceDays * 86400}${production ? "; Secure" : ""}`,
  );
}
function setSession(res, token, production) {
  res.setHeader(
    "Set-Cookie",
    cookieName +
      "=" +
      (token ?? "") +
      "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
      (token ? sessionDays * 86400 : 0) +
      (production ? "; Secure" : ""),
  );
}
function json(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}
export function createApp({
  dbPath,
  production = false,
  origin,
  mailOrigin = origin,
  sendMail,
  registrationCode,
  trustProxy = false,
  mapFetch,
  productFetch,
  chatgptFile = null,
  chatgptModel = null,
  chatgptFetch,
  pushFile = null,
  pushFetch,
  watch = null,
  webRoot = webDefault,
}) {
  if (
    production &&
    (!origin ||
      new URL(origin).protocol !== "https:" ||
      new URL(origin).origin !== origin)
  )
    throw new Error("Production requires exact HTTPS ZWEI_ORIGIN");
  if (production && registrationCode && registrationCode.length < 16)
    throw new Error("ZWEI_REGISTRATION_CODE must be at least 16 characters");
  const trustedOrigin = trustedMailOrigin(mailOrigin, production);
  if (production && trustedOrigin !== origin)
    throw new Error("Account mail origin must match ZWEI_ORIGIN");
  if (typeof sendMail !== "function")
    throw new Error("Account mail delivery must be configured");
  const mapTile = createTileSource({
    referer: trustedOrigin,
    fetcher: mapFetch,
  });
  const products = createProductSource({ fetcher: productFetch });
  const chatgpt = chatgptFile
    ? createChatGpt({
        path: chatgptFile,
        model: chatgptModel,
        fetcher: chatgptFetch,
      })
    : null;
  const estimateMeal = chatgpt && createMealPhoto({ chatgpt });
  const push = pushFile
    ? createPush({
        keys: pushKeys(pushFile),
        subject: trustedOrigin,
        fetcher: pushFetch,
      })
    : null;
  const store = openStore(dbPath, {
    production,
    registrationCode,
    // Delivery happens after the response and never affects the change itself.
    onNews: push && ((news) => void push.send(store.push, news)),
  });
  // Optional services are absent when the server has no place for their keys.
  const withServices = (dashboard) => ({
    ...dashboard,
    ...(chatgpt ? { chatgpt: chatgpt.status(dashboard.me.email) } : {}),
    ...(push
      ? {
          push: {
            publicKey: push.publicKey,
            ...store.push.preferences(dashboard.me.id),
          },
        }
      : {}),
  });
  let pendingMail = 0;
  function deliver(delivery) {
    if (!delivery) return;
    if (pendingMail >= 20) {
      console.error("Account email queue full");
      return;
    }
    pendingMail++;
    // Delivery happens independently of the generic HTTP response to avoid exposing account existence.
    Promise.resolve()
      .then(() => sendMail(accountMessage(trustedOrigin, delivery)))
      .catch((error) =>
        console.error(
          "Account email delivery failed",
          error?.code ?? "unknown",
        ),
      )
      .finally(() => pendingMail--);
  }
  const clientAddress = (req) => {
    const forwarded = req.headers["x-zwei-client-ip"];
    return clientNetwork(
      trustProxy && typeof forwarded === "string" && isIP(forwarded)
        ? forwarded
        : (req.socket.remoteAddress ?? "unknown"),
    );
  };
  const authRate = new Map();
  const limitAuth = (client) => {
    const t = Date.now();
    for (const [key, value] of authRate)
      if (value.reset < t) authRate.delete(key);
    const record = authRate.get(client) ?? { n: 0, reset: t + 60000 };
    if (record.n >= 20) fail(429, "Too many requests. Please try again later.");
    if (authRate.size >= 10000 && !authRate.has(client))
      fail(503, "Please try again later");
    record.n++;
    authRate.set(client, record);
  };
  const root = resolve(webRoot);
  // Production files never change while the server runs; development files do.
  const release = production ? webVersion(root) : null;
  const currentVersion = () => release ?? webVersion(root);
  const server = http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    if (production)
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
    let path = "";
    try {
      path = requestPath(req);
      const verb = req.method;
      if (path.startsWith("/api/")) {
        if (!["GET", "POST", "DELETE"].includes(verb))
          fail(405, "Method not supported");
        // The only write without a session. It is called by a shortcut on the phone, which
        // sends no origin. Cookies are ignored, so another website cannot use it.
        if (path === importPath && verb === "POST") {
          const token = /^Bearer ([0-9a-f]{64})$/i.exec(
            req.headers.authorization ?? "",
          )?.[1];
          try {
            // Checked before the body is read, and again when the workout is saved.
            limitAuth(`import:${store.checkImport(token)}`);
          } catch (error) {
            if (error.status === 401) limitAuth(clientAddress(req));
            throw error;
          }
          const body = await readJson(req);
          return json(res, 200, store.importWorkout(token, body));
        }
        if (verb !== "GET") {
          const allowed = origin ?? "http://" + req.headers.host;
          if (req.headers.origin !== allowed) fail(403, "Origin not allowed");
        }
        if (path === "/api/health" && verb === "GET")
          return json(res, 200, {
            ok: true,
            version: currentVersion(),
            registrationEnabled: !production || Boolean(registrationCode),
            registrationCodeRequired: Boolean(registrationCode),
            emailVerificationRequired: true,
          });
        if (
          verb === "POST" &&
          [
            "/api/register",
            "/api/login",
            "/api/verify-email",
            "/api/recover",
            "/api/reset-password",
          ].includes(path)
        ) {
          limitAuth(clientAddress(req));
          const body = await readJson(req);
          const startedAt = performance.now();
          let delivery = null;
          let token = null;
          let device = null;
          const response = { ok: true };
          if (path === "/api/register") {
            delivery = store.register(body);
            response.verificationRequired = true;
          } else if (path === "/api/login") {
            const result = store.login(body, clientOf(req));
            token = result.token ?? null;
            device = result.device ?? null;
            delivery = result.delivery;
            if (result.verificationRequired)
              response.verificationRequired = true;
          } else if (path === "/api/recover") {
            delivery = store.requestRecovery(body);
          } else if (path === "/api/verify-email") {
            store.verifyEmail(body);
          } else {
            delivery = store.resetPassword(body);
          }
          // Use the same response-time floor for accepted requests regardless of account existence.
          if (path === "/api/register" || path === "/api/recover")
            await delay(Math.max(0, 200 - (performance.now() - startedAt)));
          if (path !== "/api/recover") {
            const previousToken = sessionToken(req);
            if (previousToken) store.logout(previousToken);
            setSession(res, token, production);
            if (device) setDevice(res, device, production);
          }
          json(res, 200, response);
          deliver(delivery);
          return;
        }
        const token = sessionToken(req);
        if (path === "/api/logout" && verb === "POST") {
          if (token) {
            let owner;
            try {
              owner = store.authenticate(token);
            } catch (e) {
              if (!(e instanceof HttpError) || e.status !== 401) throw e;
            }
            if (owner)
              store.ensureContext(
                owner,
                req.headers["x-zwei-actor"],
                req.headers["x-zwei-pair"],
              );
            store.logout(token);
          }
          setSession(res, null, production);
          return json(res, 200, { ok: true });
        }
        const uid = store.authenticate(token);
        if (req.headers["x-zwei-actor"] && req.headers["x-zwei-actor"] !== uid)
          fail(409, "Account changed. Please sign in again.");
        if (path === "/api/dashboard" && verb === "GET") {
          const client = clientOf(req);
          const adopted = store.signIns.touch(uid, token, client);
          const dashboard = {
            ...withServices(store.dashboard(uid)),
            signIns: store.signIns.list(uid, token),
          };
          const renewed = store.renewSession(token);
          if (renewed) setSession(res, token, production);
          const device = adopted ?? (renewed ? client.device : null);
          if (/^[0-9a-f]{64}$/.test(device)) setDevice(res, device, production);
          return json(res, 200, dashboard);
        }
        if (path === "/api/nutrition/products" && verb === "GET") {
          const query = new URL(req.url, "http://localhost").searchParams;
          const found = await products.search(
            query.get("q"),
            query.get("store") || null,
          );
          store.authenticate(token);
          return json(res, 200, { products: found });
        }
        const code = /^\/api\/nutrition\/products\/(\d{1,20})$/.exec(path);
        if (code && verb === "GET") {
          const product = await products.product(code[1]);
          store.authenticate(token);
          return json(res, 200, { product });
        }
        const route = /^\/api\/workouts\/([\w-]{1,80})\/route$/.exec(path);
        if (route && verb === "GET")
          return json(res, 200, store.workoutRoute(uid, route[1]));
        const photo = /^\/api\/photos\/([\w-]{1,80})$/.exec(path);
        if (photo && verb === "GET") {
          const image = store.photo(uid, photo[1]);
          res.writeHead(200, {
            "Content-Type": "image/jpeg",
            "Cache-Control": "no-store",
            "Content-Length": image.length,
          });
          return res.end(image);
        }
        const tile = /^\/api\/map\/(\d+)\/(\d+)\/(\d+)$/.exec(path);
        if (tile && verb === "GET") {
          const image = await mapTile(...tile.slice(1));
          res.writeHead(200, {
            "Content-Type": "image/png",
            "Cache-Control": "private, max-age=604800",
            "Content-Length": image.length,
          });
          return res.end(image);
        }
        if (path === "/api/export" && verb === "GET") {
          store.ensureContext(
            uid,
            req.headers["x-zwei-actor"],
            req.headers["x-zwei-pair"],
          );
          res.setHeader(
            "Content-Disposition",
            'attachment; filename="zwei-export.json"',
          );
          return json(res, 200, store.exportOwn(uid));
        }
        if (chatgpt && path === "/api/nutrition/photo" && verb === "POST") {
          const b = await readJson(req, maxPhotoLength + 1000);
          const { me } = store.dashboard(store.authenticate(token));
          if (req.headers["x-zwei-actor"] !== me.id)
            fail(409, "Account changed. Please sign in again.");
          const estimate = await estimateMeal(me.email, b);
          store.authenticate(token);
          return json(res, 200, estimate);
        }
        if (chatgpt && path === "/api/chatgpt/disconnect" && verb === "POST") {
          await readJson(req);
          const { me } = store.dashboard(store.authenticate(token));
          if (req.headers["x-zwei-actor"] !== me.id)
            fail(409, "Account changed. Please sign in again.");
          return json(res, 200, await chatgpt.disconnect(me.email));
        }
        if (path === "/api/sign-ins/end" && verb === "POST") {
          const b = await readJson(req);
          const currentUid = store.authenticate(token);
          store.ensureContext(
            currentUid,
            req.headers["x-zwei-actor"],
            req.headers["x-zwei-pair"],
          );
          return json(res, 200, store.signIns.end(currentUid, token, b));
        }
        const device = /^\/api\/push\/(subscribe|unsubscribe)$/.exec(path)?.[1];
        if (push && device && verb === "POST") {
          const b = await readJson(req);
          const currentUid = store.authenticate(token);
          store.ensureContext(
            currentUid,
            req.headers["x-zwei-actor"],
            req.headers["x-zwei-pair"],
          );
          if (device === "subscribe")
            store.push.subscribe(currentUid, token, b);
          else store.push.unsubscribe(currentUid, b.endpoint);
          return json(res, 200, { ok: true });
        }
        if (verb === "POST" || verb === "DELETE") {
          // Up to 100 ingredients in addition to the photos.
          const photos = acceptedPhotos(path);
          const limit = photos ? photos * maxPhotoLength + 60000 : undefined;
          const b = verb === "POST" ? await readJson(req, limit) : {};
          // Revalidate after awaiting body: another tab may have revoked this session.
          const currentUid = store.authenticate(token);
          // Checks a password, so a stolen session must not allow endless guesses.
          if (path === "/api/account/delete")
            limitAuth(`account:${currentUid}`);
          const deleted =
            path === "/api/account/delete" && store.dashboard(currentUid).me;
          const result = store.mutate(
            currentUid,
            req.headers["x-zwei-actor"],
            req.headers["x-zwei-pair"],
            path,
            verb,
            b,
          );
          if (deleted) {
            setSession(res, null, production);
            chatgpt?.disconnect(deleted.email).catch(() => {});
          }
          return json(res, 200, result);
        }
        fail(404, "Endpoint not found");
      }
      if (verb !== "GET" && verb !== "HEAD") fail(405, "Method not supported");
      if (production && path.endsWith(".test.mjs")) fail(404, "Not found");
      const target = resolve(root, "." + (path === "/" ? "/index.html" : path));
      if (!target.startsWith(root + sep)) fail(404, "Not found");
      const mime = types[extname(target)];
      if (!mime) fail(404, "Not found");
      const info = await stat(target).catch(() => null);
      if (!info?.isFile()) fail(404, "Not found");
      let body = await readFile(target);
      if (versionedFiles.has(relative(root, target)))
        body = Buffer.from(
          body.toString("utf8").replace(versionPlaceholder, currentVersion()),
        );
      res.writeHead(200, {
        "Content-Type": mime,
        // Photos of recipes hardly change and would otherwise load again on every visit.
        "Cache-Control":
          mime === "image/webp" ? "public, max-age=604800" : "no-cache",
        "Content-Length": body.length,
      });
      if (verb === "HEAD") return res.end();
      res.end(body);
    } catch (e) {
      const known = e instanceof HttpError;
      const status = known ? e.status : 500;
      // A phone that lost its connection while sending is not a fault of the server.
      const interrupted = !known && req.destroyed && !req.complete;
      const reference =
        status >= 500 && !interrupted
          ? reportProblem(e, {
              method: req.method,
              path,
              status,
              version: currentVersion(),
            })
          : null;
      // Outages of connected services (503) are in the log, but need no warning.
      if (status === 500 && reference) watch?.error(reference);
      if (path === "/api/login" && (status === 401 || status === 429))
        watch?.failedLogin(clientAddress(req));
      if (res.headersSent) return res.destroy();
      json(res, status, {
        error: known
          ? e.message
          : `Something went wrong in ZWEI. Please try again later. Reference: ${reference}`,
      });
    }
  });
  // Leaves time to upload several photos on a slow mobile connection.
  server.requestTimeout = 180000;
  server.headersTimeout = 10000;
  server.on("close", () => {
    store.close();
    watch
      ?.close()
      .catch((error) =>
        console.error("Server watch did not close", error?.code ?? "unknown"),
      );
  });
  return server;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const production = process.env.NODE_ENV === "production";
  if (production && !process.env.ZWEI_DB)
    throw new Error("Production requires an explicit persistent ZWEI_DB path");
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT must be an integer from 1 to 65535");
  process.umask(0o077);
  const dbPath = resolve(process.env.ZWEI_DB ?? "data/zwei.sqlite");
  await mkdir(dirname(dbPath), { recursive: true, mode: 0o700 });
  const sendMail = createSmtpMailer(process.env);
  const watch =
    process.env.ZWEI_ALERT_EMAIL && process.env.ZWEI_WATCH_DB
      ? openWatch({
          path: process.env.ZWEI_WATCH_DB,
          to: process.env.ZWEI_ALERT_EMAIL,
          sendMail,
        })
      : null;
  const server = createApp({
    dbPath,
    production,
    origin: process.env.ZWEI_ORIGIN,
    sendMail,
    watch,
    registrationCode: process.env.ZWEI_REGISTRATION_CODE,
    trustProxy: process.env.ZWEI_TRUST_PROXY === "1",
    chatgptFile: process.env.ZWEI_CHATGPT_FILE || null,
    chatgptModel: process.env.ZWEI_CHATGPT_MODEL || null,
    pushFile: process.env.ZWEI_PUSH_FILE || null,
  });
  const shutdown = () => {
    server.close();
    setTimeout(() => process.exit(1), 15000).unref();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  watch?.start();
  server.listen(port, process.env.HOST ?? "127.0.0.1", () =>
    console.log("ZWEI listening on port", server.address().port),
  );
}
