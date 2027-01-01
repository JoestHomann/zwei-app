import { randomBytes } from "node:crypto";
import { fail, validate } from "./validation.mjs";
import { id, now, sha } from "./primitives.mjs";

// Who is signed in where. Every session has one entry with a readable name of its device,
// and every account remembers the devices it has used, so that a new one can be reported.
// The browser keeps a random device key; only its digest is stored. Neither the address
// nor the full browser identification is kept.
const newDeviceMails = 5;
const deviceKey = /^[0-9a-f]{64}$/;
// The longest time browsers keep a cookie.
export const deviceDays = 400;

export function migrateSignIns(db) {
  // Separate from the sessions table, so that an older release can be restored.
  db.exec(`
CREATE TABLE IF NOT EXISTS sign_ins (
  id TEXT PRIMARY KEY,
  session TEXT NOT NULL UNIQUE REFERENCES sessions(digest) ON DELETE CASCADE,
  device TEXT,
  name TEXT,
  created_at TEXT,
  used_at TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS known_devices (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device TEXT NOT NULL,
  created_at TEXT NOT NULL,
  used_at TEXT NOT NULL,
  PRIMARY KEY(user_id,device)
) STRICT;
`);
  // Sessions of an older release. They are extended once a day while in use, so their end
  // tells the day they were used last. The device is named when it opens ZWEI again.
  db.exec(`
INSERT INTO sign_ins(id,session,used_at)
SELECT lower(hex(randomblob(16))),digest,strftime('%Y-%m-%dT%H:%M:%fZ',expires_at,'-30 days')
FROM sessions WHERE digest NOT IN (SELECT session FROM sign_ins);
`);
}

// Names a device from a fixed list of words, because the browser can send any text.
export function deviceName(userAgent) {
  const agent = typeof userAgent === "string" ? userAgent.slice(0, 500) : "";
  const first = (names) => names.find(([pattern]) => pattern.test(agent))?.[1];
  const browser = first([
    [/\bEdg(?:e|A|iOS)?\//, "Edge"],
    [/\b(?:OPR|OPT|Opera)\//, "Opera"],
    [/\bSamsungBrowser\//, "Samsung Internet"],
    [/\b(?:Firefox|FxiOS)\//, "Firefox"],
    [/\b(?:Chrome|CriOS|Chromium)\//, "Chrome"],
    [/\bVersion\/.*\bSafari\//, "Safari"],
  ]);
  const system = first([
    [/\biPhone\b/, "iPhone"],
    [/\biPad\b/, "iPad"],
    [/\bAndroid\b/, "Android"],
    [/\bWindows\b/, "Windows"],
    [/\bCrOS\b/, "Chromebook"],
    // Safari on an iPad introduces itself as a Mac.
    [/\bMacintosh\b/, browser === "Safari" || !browser ? "Mac or iPad" : "Mac"],
    [/\bLinux\b/, "Linux"],
  ]);
  // Apps on the Home Screen of an iPhone leave out the name of the browser.
  const app =
    !browser && /\b(?:iPhone|iPad)\b.*\bAppleWebKit\//.test(agent)
      ? "Home Screen app"
      : null;
  return [system, browser ?? app].filter(Boolean).join(" · ") || null;
}

export function signInStore({ query, one, run }) {
  // Returns the key for the cookie and whether the account has never used this device.
  function remember(uid, offered) {
    const key =
      typeof offered === "string" && deviceKey.test(offered)
        ? offered
        : randomBytes(32).toString("hex");
    const digest = sha(key);
    const time = now();
    const known = run(
      "UPDATE known_devices SET used_at=? WHERE user_id=? AND device=?",
      time,
      uid,
      digest,
    ).changes;
    if (!known)
      run("INSERT INTO known_devices VALUES(?,?,?,?)", uid, digest, time, time);
    return { key, digest, isNew: !known };
  }
  // The very first sign-in directly follows the confirmed email address.
  const expected = (account) =>
    Date.parse(account.email_verified_at) > Date.now() - 3600000 &&
    !one("SELECT 1 FROM known_devices WHERE user_id=?", account.id);
  function add(account, session, { device, userAgent } = {}) {
    run(
      "DELETE FROM known_devices WHERE used_at<?",
      new Date(Date.now() - deviceDays * 864e5).toISOString(),
    );
    const first = expected(account);
    const { key, digest, isNew } = remember(account.id, device);
    const name = deviceName(userAgent);
    const time = now();
    run(
      "INSERT INTO sign_ins VALUES(?,?,?,?,?,?)",
      id(),
      sha(session),
      digest,
      name,
      time,
      time,
    );
    // Somebody who knows the password must not be able to flood the inbox.
    const recent = one(
      "SELECT COUNT(*) AS count FROM known_devices WHERE user_id=? AND created_at>?",
      account.id,
      new Date(Date.now() - 3600000).toISOString(),
    ).count;
    return {
      device: key,
      delivery:
        isNew && !first && recent <= newDeviceMails
          ? {
              to: account.email,
              purpose: "new-device",
              name,
              time,
              timeZone: one(
                "SELECT time_zone FROM profile_preferences WHERE user_id=?",
                account.id,
              )?.time_zone,
            }
          : null,
    };
  }
  // Called while ZWEI is open. A session from an older release learns its device here and
  // gets the key for its cookie.
  function touch(uid, session, { device, userAgent } = {}) {
    const digest = sha(session);
    const row = one(
      "SELECT device,used_at FROM sign_ins WHERE session=?",
      digest,
    );
    if (!row) return null;
    const adopted = row.device === null ? remember(uid, device) : null;
    if (adopted || row.used_at < new Date(Date.now() - 5 * 60000).toISOString())
      run(
        "UPDATE sign_ins SET used_at=?,name=COALESCE(?,name),device=COALESCE(device,?) WHERE session=?",
        now(),
        deviceName(userAgent),
        adopted?.digest ?? null,
        digest,
      );
    return adopted?.key ?? null;
  }
  const rows = (uid) =>
    query(
      `SELECT i.id,i.session,i.device,i.name,i.created_at AS createdAt,i.used_at AS usedAt
       FROM sign_ins i JOIN sessions s ON s.digest=i.session
       WHERE s.user_id=? AND s.expires_at>? ORDER BY i.used_at DESC,i.id`,
      uid,
      now(),
    );
  const list = (uid, session) =>
    rows(uid)
      .map(({ session: digest, device, ...row }) => ({
        ...row,
        current: digest === sha(session),
      }))
      .sort((a, b) => b.current - a.current);
  // Ends one other session or all of them. Their devices count as new afterwards.
  function end(uid, session, body) {
    const { id: signIn, others } = body;
    validate(
      others === true ? signIn === undefined : typeof signIn === "string",
    );
    const current = sha(session);
    const ended = rows(uid).filter((row) =>
      others ? row.session !== current : row.id === signIn,
    );
    if (ended.some((row) => row.session === current))
      fail(400, "Use Sign out to end the session on this device.");
    const own = one("SELECT device FROM sign_ins WHERE session=?", current);
    for (const row of ended) {
      run(
        "DELETE FROM sessions WHERE digest=? AND user_id=?",
        row.session,
        uid,
      );
      if (row.device !== own?.device)
        run(
          "DELETE FROM known_devices WHERE user_id=? AND device=?",
          uid,
          row.device,
        );
    }
    if (others)
      run(
        "DELETE FROM known_devices WHERE user_id=? AND device IS NOT ?",
        uid,
        own?.device ?? null,
      );
    return { ok: true, ended: ended.length };
  }
  return {
    add,
    touch,
    list,
    end,
    own: (uid) =>
      rows(uid).map(({ name, createdAt, usedAt }) => ({
        name,
        createdAt,
        usedAt,
      })),
    forgetDevices: (uid) =>
      run("DELETE FROM known_devices WHERE user_id=?", uid),
  };
}
