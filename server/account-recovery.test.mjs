import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "./index.mjs";
import { openStore } from "./store.mjs";
import { sha } from "./primitives.mjs";
import { trustedMailOrigin, createSmtpMailer } from "./mail.mjs";

const account = {
  name: "Test",
  email: "verified@example.invalid",
  password: "Original-password-123",
};
const newPassword = "New-password-456";
const tokenOf = (message) => new URL(message.link).hash.split("=")[1];

test("HTTP verification and recovery hide account existence, preserve data and revoke all sessions", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-recovery-http-"));
  const path = join(dir, "test.sqlite");
  const messages = [];
  const server = createApp({
    dbPath: path,
    mailOrigin: "https://zwei.example.test",
    sendMail: (message) => messages.push(message),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (route, body, extraHeaders = {}) => {
    const r = await fetch(base + "/api/" + route, {
      method: "POST",
      headers: {
        origin: base,
        "content-type": "application/json",
        ...extraHeaders,
      },
      body: JSON.stringify(body),
    });
    return {
      status: r.status,
      data: await r.json(),
      cookie: r.headers.get("set-cookie"),
    };
  };
  const dashboard = (cookie = "") =>
    fetch(base + "/api/dashboard", { headers: { cookie } });
  const verify = await post("register", account);
  assert.equal(verify.status, 200);
  assert.deepEqual(verify.data, { ok: true, verificationRequired: true });
  assert.match(verify.cookie, /Max-Age=0/);
  assert.equal((await dashboard(verify.cookie.split(";")[0])).status, 401);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, account.email);
  assert.equal(messages[0].subject, "ZWEI · Verify your email address");
  assert.match(
    messages[0].link,
    /^https:\/\/zwei\.example\.test\/#verify=[0-9a-f]{64}$/,
  );
  const verificationToken = tokenOf(messages[0]);
  const duplicate = await post("register", {
    ...account,
    password: "Different-password-123",
  });
  assert.deepEqual(duplicate.data, verify.data);
  assert.equal(messages.length, 1);
  const unverifiedRecovery = await post("recover", { email: account.email });
  const unknownRecovery = await post("recover", {
    email: "unknown@example.invalid",
  });
  assert.deepEqual(unverifiedRecovery.data, unknownRecovery.data);
  assert.equal(messages.length, 1);
  const unverifiedLogin = await post("login", account);
  assert.equal(unverifiedLogin.data.verificationRequired, true);
  assert.match(unverifiedLogin.cookie, /Max-Age=0/);
  assert.equal(
    (await post("login", { ...account, password: "wrong" })).status,
    401,
  );
  assert.equal(
    (
      await post("reset-password", {
        token: verificationToken,
        password: newPassword,
        passwordConfirmation: newPassword,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post("verify-email", {
        token: verificationToken,
        password: "wrong",
      })
    ).status,
    400,
  );
  const verified = await post("verify-email", {
    token: verificationToken,
    password: account.password,
  });
  assert.equal(verified.status, 200);
  assert.match(verified.cookie, /Max-Age=0/);
  assert.equal(
    (
      await post("verify-email", {
        token: verificationToken,
        password: account.password,
      })
    ).status,
    400,
  );
  const firstLogin = await post("login", account);
  const secondLogin = await post("login", account);
  // Without its key, the second sign-in comes from a device that is not known yet.
  assert.equal(messages.pop().subject, "ZWEI · New sign-in to your account");
  const cookies = [firstLogin, secondLogin].map((r) => r.cookie.split(";")[0]);
  const initialDashboard = await (await dashboard(cookies[0])).json();
  assert.ok(initialDashboard.me.emailVerifiedAt);
  assert.equal(
    (
      await post(
        "workouts",
        {
          kind: "Walk",
          date: new Date().toISOString().slice(0, 10),
          minutes: 25,
          shared: false,
        },
        {
          cookie: cookies[0],
          "X-Zwei-Actor": initialDashboard.me.id,
          "X-Zwei-Pair": "none",
        },
      )
    ).status,
    200,
  );
  const known = await post("recover", { email: account.email });
  assert.deepEqual(known.data, unknownRecovery.data);
  assert.equal(messages.length, 2);
  assert.equal(messages.at(-1).subject, "ZWEI · Reset your password");
  assert.match(
    messages.at(-1).link,
    /^https:\/\/zwei\.example\.test\/#reset=[0-9a-f]{64}$/,
  );
  const resetToken = tokenOf(messages.at(-1));
  assert.equal((await post("recover", { email: account.email })).status, 200);
  assert.equal(messages.length, 2);
  assert.equal(
    (
      await post("reset-password", {
        token: resetToken,
        password: newPassword,
        passwordConfirmation: "different",
      })
    ).status,
    400,
  );
  for (const cookie of cookies)
    assert.equal((await dashboard(cookie)).status, 200);
  const reset = await post("reset-password", {
    token: resetToken,
    password: newPassword,
    passwordConfirmation: newPassword,
  });
  assert.equal(reset.status, 200);
  assert.match(reset.cookie, /Max-Age=0/);
  assert.equal(messages.length, 3);
  assert.equal(messages.at(-1).subject, "ZWEI · Your password has changed");
  assert.equal(messages.at(-1).link, undefined);
  assert.doesNotMatch(messages.at(-1).text, /New-password-456/);
  for (const cookie of cookies)
    assert.equal((await dashboard(cookie)).status, 401);
  assert.equal(
    (
      await post("reset-password", {
        token: resetToken,
        password: newPassword,
        passwordConfirmation: newPassword,
      })
    ).status,
    400,
  );
  assert.equal((await post("login", account)).status, 401);
  const after = await post("login", { ...account, password: newPassword });
  const restored = await (await dashboard(after.cookie.split(";")[0])).json();
  assert.equal(restored.me.id, initialDashboard.me.id);
  assert.equal(restored.workouts[0].minutes, 25);
});

test("account tokens are hashed, expire, have separate purposes and are rate limited per account", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-recovery-tokens-"));
  const path = join(dir, "test.sqlite");
  const store = openStore(path);
  const db = new DatabaseSync(path);
  t.after(async () => {
    db.close();
    store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const verify = store.register(account);
  const row = db.prepare("SELECT * FROM account_tokens").get();
  assert.equal(row.digest, sha(verify.token));
  assert.equal(row.purpose, "verify");
  assert.equal(
    Date.parse(row.expires_at) - Date.parse(row.issued_at),
    86400000,
  );
  assert.equal(JSON.stringify(row).includes(verify.token), false);
  assert.equal(store.login(account).delivery, null);
  db.prepare(
    "UPDATE account_tokens SET expires_at=?,issued_at=? WHERE digest=?",
  ).run(
    new Date(Date.now() - 1000).toISOString(),
    new Date(Date.now() - 120000).toISOString(),
    row.digest,
  );
  assert.throws(
    () =>
      store.verifyEmail({ token: verify.token, password: account.password }),
    { status: 400 },
  );
  const next = store.login(account).delivery;
  assert.notEqual(next.token, verify.token);
  store.verifyEmail({ token: next.token, password: account.password });
  const firstReset = store.requestRecovery(account);
  const resetRow = db
    .prepare("SELECT * FROM account_tokens WHERE digest=?")
    .get(sha(firstReset.token));
  assert.equal(resetRow.purpose, "reset");
  assert.equal(
    Date.parse(resetRow.expires_at) - Date.parse(resetRow.issued_at),
    1800000,
  );
  assert.throws(
    () =>
      store.verifyEmail({
        token: firstReset.token,
        password: account.password,
      }),
    { status: 400 },
  );
  assert.equal(store.requestRecovery(account), null);
  db.prepare(
    "UPDATE account_tokens SET issued_at=?,expires_at=? WHERE digest=?",
  ).run(
    new Date(Date.now() - 120000).toISOString(),
    new Date(Date.now() - 1000).toISOString(),
    sha(firstReset.token),
  );
  assert.throws(
    () =>
      store.resetPassword({
        token: firstReset.token,
        password: newPassword,
        passwordConfirmation: newPassword,
      }),
    { status: 400 },
  );
  const secondReset = store.requestRecovery(account);
  db.prepare("UPDATE account_tokens SET issued_at=? WHERE digest=?").run(
    new Date(Date.now() - 120000).toISOString(),
    sha(secondReset.token),
  );
  const thirdReset = store.requestRecovery(account);
  db.prepare("UPDATE account_tokens SET issued_at=? WHERE digest=?").run(
    new Date(Date.now() - 120000).toISOString(),
    sha(thirdReset.token),
  );
  assert.equal(store.requestRecovery(account), null);
  store.resetPassword({
    token: secondReset.token,
    password: newPassword,
    passwordConfirmation: newPassword,
  });
  assert.throws(
    () =>
      store.resetPassword({
        token: thirdReset.token,
        password: newPassword,
        passwordConfirmation: newPassword,
      }),
    { status: 400 },
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM account_tokens").get().count,
    0,
  );
});

test("migration of an existing account preserves private data and requires password plus email verification", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-recovery-migrate-"));
  const path = join(dir, "test.sqlite");
  let store = openStore(path);
  t.after(async () => {
    store?.close();
    await rm(dir, { recursive: true, force: true });
  });
  const verify = store.register(account);
  store.verifyEmail({ token: verify.token, password: account.password });
  const oldSession = store.login(account).token;
  const uid = store.authenticate(oldSession);
  store.mutate(uid, uid, "none", "/api/workouts", "POST", {
    kind: "Walk",
    minutes: 19,
    date: new Date().toISOString().slice(0, 10),
    shared: false,
  });
  store.close();
  store = null;
  const db = new DatabaseSync(path);
  try {
    db.exec(
      "DROP TABLE account_tokens; ALTER TABLE users DROP COLUMN email_verified_at;",
    );
  } finally {
    db.close();
  }
  store = openStore(path);
  assert.throws(() => store.authenticate(oldSession), { status: 401 });
  assert.equal(store.requestRecovery(account), null);
  const login = store.login(account);
  assert.equal(login.verificationRequired, true);
  assert.throws(
    () => store.verifyEmail({ token: login.delivery.token, password: "wrong" }),
    { status: 400 },
  );
  store.verifyEmail({
    token: login.delivery.token,
    password: account.password,
  });
  assert.throws(() => store.authenticate(oldSession), { status: 401 });
  const session = store.login(account).token;
  assert.equal(store.authenticate(session), uid);
  assert.equal(store.dashboard(uid).workouts[0].minutes, 19);
  assert.ok(store.requestRecovery(account));
});

test("account mail configuration fails closed and uses only trusted origins", () => {
  assert.throws(() => createSmtpMailer({}), /Configure ZWEI_SMTP_HOST/);
  assert.throws(
    () => trustedMailOrigin("https://zwei.example.test/path", true),
    /exact HTTPS/,
  );
  assert.throws(
    () => trustedMailOrigin("http://127.0.0.1:4173", true),
    /exact HTTPS/,
  );
  assert.equal(
    trustedMailOrigin("http://127.0.0.1:4173"),
    "http://127.0.0.1:4173",
  );
  assert.throws(
    () =>
      createApp({
        dbPath: ":memory:",
        production: true,
        origin: "https://zwei.example.test",
      }),
    /delivery must be configured/,
  );
  assert.throws(
    () =>
      createApp({
        dbPath: ":memory:",
        production: true,
        origin: "https://zwei.example.test",
        mailOrigin: "https://other.example.test",
        sendMail: () => {},
      }),
    /must match/,
  );
});
