import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";
import {
  linkSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import { fail, validate } from "./validation.mjs";
import { id, now, sha } from "./primitives.mjs";

// Notifications through the push services of the browsers, without another provider.
// Standards: RFC 8030 (Web Push), RFC 8291 (encryption) and RFC 8292 (VAPID).
const curve = "prime256v1";
const base64url = (data) => Buffer.from(data).toString("base64url");
const decode = (value) => Buffer.from(value, "base64url");

// The server identifies itself with one key pair. It stays in a protected file outside
// the database, so that neither backups nor exports contain it. If the file is lost,
// devices register again with a new key when ZWEI is opened.
export function pushKeys(path) {
  const read = () => JSON.parse(readFileSync(path, "utf8"));
  try {
    return read();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const ecdh = createECDH(curve);
  ecdh.generateKeys();
  const keys = {
    publicKey: base64url(ecdh.getPublicKey()),
    privateKey: base64url(ecdh.getPrivateKey()),
  };
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const next = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(next, JSON.stringify(keys, null, 2) + "\n", { mode: 0o600 });
    // Fails instead of replacing a key that another process has just created.
    linkSync(next, path);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  } finally {
    rmSync(next, { force: true });
  }
  return read();
}

// The server only ever contacts the push services of the known browsers.
const hosts =
  /^(?:web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com)$/;
export function parseSubscription(body) {
  const message = "This device cannot receive notifications.";
  const { endpoint, keys } = body;
  validate(typeof endpoint === "string" && endpoint.length <= 1000, message);
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    fail(400, message);
  }
  validate(
    url.protocol === "https:" &&
      hosts.test(url.hostname) &&
      !url.port &&
      !url.username &&
      !url.password,
    message,
  );
  validate(
    typeof keys?.p256dh === "string" &&
      typeof keys.auth === "string" &&
      decode(keys.p256dh).length === 65 &&
      decode(keys.auth).length === 16,
    message,
  );
  try {
    const ecdh = createECDH(curve);
    ecdh.generateKeys();
    ecdh.computeSecret(decode(keys.p256dh));
  } catch {
    fail(400, message);
  }
  return { endpoint: url.href, p256dh: keys.p256dh, auth: keys.auth };
}

export function encrypt(
  text,
  { p256dh, auth },
  { privateKey, salt = randomBytes(16) } = {},
) {
  const receiver = decode(p256dh);
  const ecdh = createECDH(curve);
  if (privateKey) ecdh.setPrivateKey(privateKey);
  else ecdh.generateKeys();
  const sender = ecdh.getPublicKey();
  const derive = (secret, from, info, length) =>
    Buffer.from(hkdfSync("sha256", secret, from, info, length));
  const secret = derive(
    ecdh.computeSecret(receiver),
    decode(auth),
    Buffer.concat([Buffer.from("WebPush: info\0"), receiver, sender]),
    32,
  );
  const cipher = createCipheriv(
    "aes-128-gcm",
    derive(secret, salt, "Content-Encoding: aes128gcm\0", 16),
    derive(secret, salt, "Content-Encoding: nonce\0", 12),
  );
  const head = Buffer.alloc(21);
  salt.copy(head);
  head.writeUInt32BE(4096, 16);
  head[20] = sender.length;
  return Buffer.concat([
    head,
    sender,
    cipher.update(text, "utf8"),
    // Marks the only record of the message.
    cipher.update(Buffer.from([2])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

export function vapid({ publicKey, privateKey }, endpoint, subject) {
  const point = decode(publicKey);
  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      d: privateKey,
      x: base64url(point.subarray(1, 33)),
      y: base64url(point.subarray(33)),
    },
  });
  const content = [
    { typ: "JWT", alg: "ES256" },
    {
      aud: new URL(endpoint).origin,
      exp: Math.floor(Date.now() / 1000) + 12 * 3600,
      sub: subject,
    },
  ]
    .map((part) => base64url(JSON.stringify(part)))
    .join(".");
  const signature = sign("sha256", Buffer.from(content), {
    key,
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${content}.${base64url(signature)}, k=${publicKey}`;
}

export function migratePush(db) {
  // A subscription ends together with the session that created it: when the person
  // signs out, resets the password or deletes the account.
  db.exec(`
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session TEXT NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions(user_id,created_at);
CREATE TABLE IF NOT EXISTS push_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  posts INTEGER NOT NULL CHECK(posts IN (0,1)),
  messages INTEGER NOT NULL CHECK(messages IN (0,1)),
  plans INTEGER NOT NULL CHECK(plans IN (0,1))
) STRICT;
`);
}

export const categories = ["posts", "messages", "plans"];
const maxDevices = 5;
export function pushStore({ query, one, run }) {
  const preferences = (uid) => {
    const row = one("SELECT * FROM push_preferences WHERE user_id=?", uid);
    return Object.fromEntries(
      categories.map((name) => [name, row ? Boolean(row[name]) : true]),
    );
  };
  return {
    preferences,
    setPreferences(uid, body) {
      validate(categories.every((name) => typeof body[name] === "boolean"));
      run(
        `INSERT INTO push_preferences(user_id,posts,messages,plans) VALUES(?,?,?,?)
         ON CONFLICT(user_id) DO UPDATE SET posts=excluded.posts,messages=excluded.messages,plans=excluded.plans`,
        uid,
        ...categories.map((name) => Number(body[name])),
      );
    },
    // A device belongs to the account that registered it last.
    subscribe(uid, token, body) {
      const { endpoint, p256dh, auth } = parseSubscription(body);
      run("DELETE FROM push_subscriptions WHERE endpoint=?", endpoint);
      run(
        "INSERT INTO push_subscriptions VALUES(?,?,?,?,?,?,?)",
        id(),
        uid,
        sha(token),
        endpoint,
        p256dh,
        auth,
        now(),
      );
      run(
        "DELETE FROM push_subscriptions WHERE user_id=? AND id NOT IN (SELECT id FROM push_subscriptions WHERE user_id=? ORDER BY created_at DESC,rowid DESC LIMIT ?)",
        uid,
        uid,
        maxDevices,
      );
    },
    unsubscribe(uid, endpoint) {
      validate(typeof endpoint === "string" && endpoint.length <= 1000);
      run(
        "DELETE FROM push_subscriptions WHERE user_id=? AND endpoint=?",
        uid,
        endpoint,
      );
    },
    expired: (subscriptionId) =>
      run("DELETE FROM push_subscriptions WHERE id=?", subscriptionId),
    devices: (uid, category) =>
      preferences(uid)[category]
        ? query(
            "SELECT p.id,endpoint,p256dh,auth FROM push_subscriptions p JOIN sessions s ON s.digest=p.session WHERE p.user_id=? AND s.expires_at>?",
            uid,
            now(),
          )
        : [],
  };
}

// Sends one notification to every device of a person. It never delays or fails the
// change that caused it. The text must stay readable on a lock screen by anyone, so it
// names what happened but never a message, a health value or another private detail.
export function createPush({ keys, subject, fetcher = fetch, limit = 60 }) {
  const sent = new Map();
  // The same news within a minute, such as a repeatedly tapped reaction, is sent once.
  const allowed = (uid, text) => {
    const since = Date.now() - 3600000;
    for (const [key, times] of sent)
      if (times.at(-1).time < since) sent.delete(key);
    const recent = (sent.get(uid) ?? []).filter(({ time }) => time > since);
    if (recent.length >= limit) return false;
    if (recent.some((x) => x.text === text && x.time > Date.now() - 60000))
      return false;
    sent.set(uid, [...recent, { text, time: Date.now() }]);
    return true;
  };
  return {
    publicKey: keys.publicKey,
    async send(store, { to, category, text, tab }) {
      const devices = store.devices(to, category);
      if (!devices.length || !allowed(to, text)) return;
      const payload = JSON.stringify({ title: "ZWEI", body: text, tab });
      await Promise.all(
        devices.map(async (device) => {
          try {
            const response = await fetcher(device.endpoint, {
              method: "POST",
              redirect: "error",
              signal: AbortSignal.timeout(10000),
              headers: {
                Authorization: vapid(keys, device.endpoint, subject),
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                TTL: "86400",
                Urgency: "normal",
              },
              body: encrypt(payload, device),
            });
            await response.body?.cancel();
            if (response.status === 404 || response.status === 410)
              store.expired(device.id);
            else if (!response.ok)
              console.error("Notification refused", response.status);
          } catch {
            console.error("Notification could not be delivered");
          }
        }),
      );
    },
  };
}
