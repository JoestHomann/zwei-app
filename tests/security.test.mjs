import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { clientNetwork, createApp } from "../server/index.mjs";
import { openStore } from "../server/store.mjs";

const origin = "https://zwei.example.invalid";
const password = "test-password-123";
const day = new Date().toISOString().slice(0, 10);
const photo =
  "data:image/jpeg;base64," +
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(97)]).toString(
    "base64",
  );

function account(store, email = "a@example.invalid") {
  const { token } = store.register({ name: "A", email, password });
  store.verifyEmail({ token, password });
  const session = store.login({ email, password }).token;
  const id = store.authenticate(session);
  return {
    id,
    session,
    send: (path, body, verb = "POST") =>
      store.mutate(id, id, "none", "/api" + path, verb, body),
    view: () => store.dashboard(id),
  };
}
async function start(t, options = {}) {
  const mail = [];
  const server = createApp({
    dbPath: ":memory:",
    production: true,
    origin,
    registrationCode: "synthetic-test-code",
    trustProxy: true,
    sendMail: (message) => mail.push(message),
    ...options,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  const post = async (path, body, headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}/api${path}`, {
      method: "POST",
      headers: { origin, "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    await response.arrayBuffer();
    return response;
  };
  return { port, mail, post };
}

test("IPv6 addresses of one network count as one client", () => {
  assert.equal(clientNetwork("203.0.113.9"), "203.0.113.9");
  assert.equal(clientNetwork("::ffff:203.0.113.9"), "203.0.113.9");
  assert.equal(clientNetwork("2001:db8:1:2::1"), "2001:db8:1:2::/64");
  assert.equal(
    clientNetwork("2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd"),
    "2001:db8:1:2::/64",
  );
  assert.equal(clientNetwork("2001:db8::5"), "2001:db8:0:0::/64");
  assert.equal(clientNetwork("::1"), "0:0:0:0::/64");
  assert.equal(clientNetwork("fe80::1%eth0"), "fe80:0:0:0::/64");
  assert.equal(clientNetwork("unknown"), "unknown");
});

test("changing the address within an IPv6 network does not avoid the sign-in limit", async (t) => {
  const { post } = await start(t);
  const login = async (address) =>
    (await post("/login", {}, { "x-zwei-client-ip": address })).status;
  for (let i = 1; i <= 20; i++)
    assert.equal(await login(`2001:db8:1:2::${i}`), 400);
  assert.equal(await login("2001:db8:1:2:ffff::1"), 429);
  assert.equal(await login("2001:db8:1:3::1"), 400);
});

test("a session in use is extended and an unused one ends", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { port, post, mail } = await start(t);
  const email = "a@example.invalid";
  await post("/register", {
    name: "A",
    email,
    password,
    code: "synthetic-test-code",
  });
  while (!mail.length) await new Promise((resolve) => setTimeout(resolve, 5));
  const token = new URL(mail[0].link).hash.split("=")[1];
  await post("/verify-email", { token, password });
  const signedIn = await post("/login", { email, password });
  const issued = signedIn.headers.get("set-cookie");
  for (const line of signedIn.headers.getSetCookie())
    assert.match(line, /; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure$/);
  const cookie = signedIn.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
  const open = async (daysLater) => {
    t.mock.timers.setTime(Date.now() + daysLater * 864e5);
    const response = await fetch(`http://127.0.0.1:${port}/api/dashboard`, {
      headers: { cookie },
    });
    await response.arrayBuffer();
    return [response.status, response.headers.get("set-cookie")];
  };
  assert.deepEqual(await open(0), [200, null]);
  assert.deepEqual(await open(20), [200, issued]);
  assert.deepEqual(await open(0), [200, null]);
  // 40 days after signing in, but only 20 after the last use.
  assert.deepEqual(await open(20), [200, issued]);
  assert.deepEqual(await open(31), [401, null]);
});

test("password guesses for deleting an account are limited", async (t) => {
  const { post, mail } = await start(t);
  const email = "a@example.invalid";
  await post("/register", {
    name: "A",
    email,
    password,
    code: "synthetic-test-code",
  });
  while (!mail.length) await new Promise((resolve) => setTimeout(resolve, 5));
  const token = new URL(mail[0].link).hash.split("=")[1];
  await post("/verify-email", { token, password });
  const signedIn = await post("/login", { email, password });
  const headers = { cookie: signedIn.headers.get("set-cookie").split(";")[0] };
  for (let i = 0; i < 20; i++)
    await post("/account/delete", { password: "wrong" }, headers);
  const last = await post("/account/delete", { password }, headers);
  assert.equal(last.status, 429);
});

test("malformed addresses are rejected as invalid requests", async (t) => {
  const { port } = await start(t);
  for (const address of ["/%", "//"]) {
    const answer = await new Promise((resolve, reject) => {
      let text = "";
      const socket = net.connect(port, "127.0.0.1", () =>
        socket.write(
          `GET ${address} HTTP/1.1\r\nHost: zwei\r\nConnection: close\r\n\r\n`,
        ),
      );
      socket.on("data", (chunk) => (text += chunk));
      socket.on("close", () => resolve(text)).on("error", reject);
    });
    assert.match(answer, /^HTTP\/1\.1 400 /);
  }
});

test("photo storage is limited per account and freed by removing photos", (t) => {
  const store = openStore(":memory:", { photoStorage: 250 });
  t.after(() => store.close());
  const a = account(store);
  const meal = { title: "Meal", date: day, shared: false, photo };
  a.send("/meal-posts", meal);
  a.send("/meal-posts", meal);
  assert.throws(() => a.send("/meal-posts", meal), { status: 409 });
  assert.equal(a.view().mealPosts.length, 2);
  account(store, "b@example.invalid").send("/meal-posts", meal);
  a.send(`/meal-posts/${a.view().mealPosts[0].id}`, {}, "DELETE");
  a.send("/meal-posts", meal);
});

test("a deleted account leaves no readable data in the database files", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-security-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "test.sqlite");
  const store = openStore(path);
  t.after(() => store.close());
  const a = account(store, "removed@example.invalid");
  a.send("/foods", { name: "Private product", energy: 100 });
  const content = async () =>
    (
      await Promise.all(
        ["", "-wal"].map((end) => readFile(path + end, "latin1")),
      )
    ).join("");
  assert.match(await content(), /Private product/);
  a.send("/account/delete", { password });
  assert.doesNotMatch(
    await content(),
    /Private product|removed@example\.invalid/,
  );
});

test("an older database is cleaned once and keeps its data", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-security-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "test.sqlite");
  let store = openStore(path);
  const { id } = account(store);
  store.close();
  const old = new DatabaseSync(path);
  old.exec(
    "PRAGMA secure_delete=OFF; PRAGMA user_version=0; CREATE TABLE leftover(x TEXT); INSERT INTO leftover VALUES('Old private entry'); DROP TABLE leftover;",
  );
  old.close();
  assert.match(await readFile(path, "latin1"), /Old private entry/);
  store = openStore(path);
  assert.equal(store.dashboard(id).me.email, "a@example.invalid");
  store.close();
  assert.doesNotMatch(await readFile(path, "latin1"), /Old private entry/);
});
