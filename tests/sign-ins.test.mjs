import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../server/index.mjs";
import { accountMessage } from "../server/mail.mjs";
import { deviceName } from "../server/sign-ins.mjs";
import { profile } from "../web/views.mjs";

const origin = "https://zwei.example.invalid";
const password = "test-password-123";
const agents = {
  homeScreen:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  safari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  chrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
};

async function start(t, dbPath = ":memory:") {
  const mail = [];
  const server = createApp({
    dbPath,
    origin,
    sendMail: (message) => mail.push(message),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let closed = null;
  const close = () =>
    (closed ??= new Promise((resolve) => server.close(resolve)));
  t.after(close);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  // A browser that keeps its cookies.
  const browser = (userAgent) => {
    const cookies = new Map();
    let me = null;
    const send = async (path, body) => {
      const response = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
          origin,
          "user-agent": userAgent,
          "content-type": "application/json",
          cookie: [...cookies].map((pair) => pair.join("=")).join("; "),
          ...(me ? { "x-zwei-actor": me, "x-zwei-pair": "none" } : {}),
        },
        body: body && JSON.stringify(body),
      });
      for (const line of response.headers.getSetCookie()) {
        const [name, value] = line.split(";")[0].split("=");
        cookies.set(name, value);
      }
      return { status: response.status, ...(await response.json()) };
    };
    return {
      cookies,
      send,
      async signIn(email) {
        me = null;
        assert.equal((await send("/login", { email, password })).status, 200);
        me = (await send("/dashboard")).me.id;
      },
      list: async () => (await send("/dashboard")).signIns,
    };
  };
  const register = async (email) => {
    const { send } = browser("setup");
    await send("/register", { name: "A", email, password });
    const token = (await nextMail()).link.split("=")[1];
    await send("/verify-email", { token, password });
  };
  const nextMail = async () => {
    for (let i = 0; i < 100 && !mail.length; i++)
      await new Promise((resolve) => setTimeout(resolve, 5));
    assert.ok(mail.length, "An email was expected");
    return mail.shift();
  };
  return { browser, register, nextMail, mail, close };
}

test("devices are named without trusting the text of the browser", () => {
  assert.equal(deviceName(agents.homeScreen), "iPhone · Home Screen app");
  assert.equal(deviceName(agents.safari), "iPhone · Safari");
  assert.equal(deviceName(agents.chrome), "Windows · Chrome");
  assert.equal(
    deviceName(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
    ),
    "Mac or iPad · Safari",
  );
  assert.equal(deviceName("<script>alert(1)</script>"), null);
  assert.equal(deviceName(undefined), null);
});

test("a new device is listed and reported once", async (t) => {
  const { browser, register, nextMail, mail } = await start(t);
  const email = "a@example.invalid";
  await register(email);
  const phone = browser(agents.homeScreen);
  await phone.signIn(email);
  const [own, ...none] = await phone.list();
  assert.deepEqual(none, []);
  assert.equal(own.name, "iPhone · Home Screen app");
  assert.equal(own.current, true);
  // The first sign-in after confirming the address is expected.
  assert.equal(mail.length, 0);

  const computer = browser(agents.chrome);
  await computer.signIn(email);
  const message = await nextMail();
  assert.equal(message.to, email);
  assert.equal(message.subject, "ZWEI · New sign-in to your account");
  assert.match(message.text, /Device: Windows · Chrome/);
  const listed = await phone.list();
  assert.deepEqual(
    listed.map(({ name, current }) => [name, current]),
    [
      ["iPhone · Home Screen app", true],
      ["Windows · Chrome", false],
    ],
  );
  // Neither digests nor keys leave the server.
  assert.deepEqual(Object.keys(listed[0]).sort(), [
    "createdAt",
    "current",
    "id",
    "name",
    "usedAt",
  ]);

  await computer.send("/logout", {});
  assert.equal((await phone.list()).length, 1);
  await computer.signIn(email);
  assert.equal(mail.length, 0, "A known device is not reported again");
});

test("a wrong password sends no email and repeated new devices do not flood the inbox", async (t) => {
  const { browser, register, mail } = await start(t);
  const email = "a@example.invalid";
  await register(email);
  const stranger = browser(agents.chrome);
  const failed = await stranger.send("/login", { email, password: "wrong" });
  assert.equal(failed.status, 401);
  assert.equal(stranger.cookies.size, 0);
  for (let i = 0; i < 8; i++) await browser(agents.chrome).signIn(email);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(mail.length, 4);
});

test("another device can be signed out and is new afterwards", async (t) => {
  const { browser, register, nextMail, mail } = await start(t);
  const email = "a@example.invalid";
  await register(email);
  await register("b@example.invalid");
  const phone = browser(agents.homeScreen);
  const computer = browser(agents.chrome);
  const partner = browser(agents.safari);
  await phone.signIn(email);
  await computer.signIn(email);
  await nextMail();
  await partner.signIn("b@example.invalid");
  const [own, other] = await phone.list();

  const end = (who, body) => who.send("/sign-ins/end", body);
  assert.equal((await end(phone, { id: own.id })).status, 400);
  assert.equal((await end(phone, {})).status, 400);
  assert.equal((await end(phone, { id: other.id, others: true })).status, 400);
  // Somebody else's sign-in looks the same as one that has already ended.
  assert.equal((await end(partner, { id: other.id })).ended, 0);
  assert.equal((await computer.send("/dashboard")).status, 200);

  assert.equal((await end(phone, { id: other.id })).ended, 1);
  assert.equal((await computer.send("/dashboard")).status, 401);
  assert.equal((await end(phone, { id: other.id })).ended, 0);

  await computer.signIn(email);
  assert.match((await nextMail()).text, /Windows · Chrome/);
  await browser(agents.safari).signIn(email);
  await nextMail();
  assert.equal((await end(phone, { others: true })).ended, 2);
  assert.equal((await phone.list()).length, 1);
  assert.equal((await partner.list()).length, 1);
  assert.equal(mail.length, 0);
});

test("sign-ins of an older release are listed and named when they are used", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-sign-ins-"));
  const dbPath = join(dir, "test.sqlite");
  const email = "a@example.invalid";
  const before = await start(t, dbPath);
  await before.register(email);
  const phone = before.browser(agents.homeScreen);
  await phone.signIn(email);
  await before.close();
  const db = new DatabaseSync(dbPath);
  // The older release knows only the three columns of a session.
  db.exec(
    "DROP TABLE sign_ins; DROP TABLE known_devices; UPDATE sessions SET expires_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','+29 days')",
  );
  db.prepare(
    "INSERT INTO sessions SELECT 'older',user_id,expires_at FROM sessions",
  ).run();
  db.close();

  const after = await start(t, dbPath);
  const again = after.browser(agents.homeScreen);
  again.cookies.set("zwei_session", phone.cookies.get("zwei_session"));
  const signIns = await again.list();
  assert.deepEqual(
    signIns.map(({ name, createdAt, current }) => [name, createdAt, current]),
    [
      ["iPhone · Home Screen app", null, true],
      [null, null, false],
    ],
  );
  const age = Date.now() - Date.parse(signIns[1].usedAt);
  assert.ok(Math.abs(age - 864e5) < 60000);
  // The device received its key, so signing in again is not reported.
  assert.match(again.cookies.get("zwei_device"), /^[0-9a-f]{64}$/);
  await again.signIn(email);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(after.mail.length, 0);
  await after.close();
  await rm(dir, { recursive: true, force: true });
});

test("the email uses the time zone of the person", () => {
  const text = (timeZone) =>
    accountMessage(origin, {
      purpose: "new-device",
      to: "a@example.invalid",
      name: null,
      time: "2027-01-01T19:30:00.000Z",
      timeZone,
    }).text;
  assert.match(text("Europe/Berlin"), /20:30 \(Europe\/Berlin\)/);
  assert.match(text(null), /19:30 \(UTC\)/);
  assert.match(text("Nowhere/Invalid"), /19:30 \(UTC\)/);
  assert.match(text(null), /Device: Unknown device/);
});

test("Profile offers to sign out other devices, never the current one", () => {
  const me = { id: "a", name: "A", email: "a@example.invalid" };
  const entry = (id, current, name = "iPhone · Safari") => ({
    id,
    current,
    name,
    createdAt: null,
    usedAt: "2027-01-01T19:30:00.000Z",
  });
  const view = (signIns) =>
    profile({
      me,
      pair: null,
      workouts: [],
      weights: [],
      signIns,
    });
  const alone = view([entry("one", true)]);
  assert.match(alone, /Signed-in devices/);
  assert.doesNotMatch(alone, /end-sign-in|end-other-sign-ins/);
  const several = view([
    entry("one", true),
    entry("two", false, "<b>"),
    entry("three", false, null),
  ]);
  assert.match(several, /data-action="end-sign-in" data-id="two"/);
  assert.doesNotMatch(several, /data-id="one"|<strong><b>/);
  assert.match(several, /Unknown device/);
  assert.match(several, /end-other-sign-ins/);
});
