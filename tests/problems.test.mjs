import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../server/index.mjs";
import { reportProblem } from "../server/problems.mjs";

const origin = "https://zwei.example.invalid";
const email = "private.person@example.invalid";
const password = "test-password-123";

function record(t) {
  const lines = [];
  t.mock.method(console, "error", (...parts) => lines.push(parts.join(" ")));
  return lines;
}
async function start(t, options = {}) {
  const mail = [];
  const server = createApp({
    dbPath: ":memory:",
    origin,
    sendMail: (message) => mail.push(message),
    ...options,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api`;
  const send = (path, body, headers = {}) =>
    fetch(url + path, {
      method: body ? "POST" : "GET",
      headers: { origin, "content-type": "application/json", ...headers },
      body: body && JSON.stringify(body),
    });
  const signIn = async () => {
    await (await send("/register", { name: "A", email, password })).json();
    while (!mail.length) await new Promise((resolve) => setTimeout(resolve, 5));
    const token = new URL(mail[0].link).hash.split("=")[1];
    await (await send("/verify-email", { token, password })).json();
    const response = await send("/login", { email, password });
    await response.json();
    const cookie = response.headers.get("set-cookie").split(";")[0];
    const { me } = await (await send("/dashboard", null, { cookie })).json();
    return { cookie, "x-zwei-actor": me.id, "x-zwei-pair": "none" };
  };
  return { send, signIn };
}
const details = (line) => JSON.parse(line.slice(line.indexOf("{")));

test("an unexpected error is logged with its place and a reference", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-problems-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dbPath = join(dir, "test.sqlite");
  const { send, signIn } = await start(t, { dbPath });
  const headers = await signIn();
  const db = new DatabaseSync(dbPath);
  db.exec("DROP TABLE weights");
  db.close();
  const lines = record(t);
  const response = await send(
    "/weights",
    { kg: 71.23, date: "2026-01-05" },
    headers,
  );
  assert.equal(response.status, 500);
  const { error } = await response.json();
  assert.equal(lines.length, 1);
  const entry = details(lines[0]);
  assert.equal(entry.request, "POST /api/weights");
  assert.equal(entry.status, 500);
  assert.match(entry.at, /^store\.mjs:\d+$/);
  assert.match(entry.cause, /ERR_SQLITE_ERROR/);
  assert.match(entry.version, /^[0-9a-f]{12}$/);
  assert.match(entry.reference, /^[0-9a-f]{8}$/);
  assert.ok(error.endsWith(`Reference: ${entry.reference}`));
  assert.doesNotMatch(
    lines[0] + error,
    /71\.23|private\.person|no such table|test-password/,
  );
});

test("an unavailable service is logged without the barcode", async (t) => {
  const { send, signIn } = await start(t, {
    productFetch: async () => new Response("", { status: 500 }),
  });
  const headers = await signIn();
  const lines = record(t);
  const response = await send(
    "/nutrition/products/4006381333931",
    null,
    headers,
  );
  assert.equal(response.status, 503);
  await response.json();
  assert.equal(lines.length, 1);
  const entry = details(lines[0]);
  assert.equal(entry.request, "GET /api/nutrition/products/:id");
  assert.match(entry.at, /^nutrition\.mjs:\d+$/);
  assert.doesNotMatch(lines[0], /4006381333931/);
});

test("rejected requests are not logged as problems", async (t) => {
  const { send } = await start(t);
  const lines = record(t);
  for (const [path, body] of [
    ["/dashboard", null],
    ["/missing", null],
    ["/login", { email, password }],
  ])
    await (await send(path, body)).json();
  assert.deepEqual(lines, []);
});

test("a problem never repeats the message of an error", () => {
  const lines = [];
  reportProblem(new SyntaxError("Unexpected token in private note"), {
    method: "GET",
    path: "/api/photos/8e0b0a52-5f0e-4f6e-9d3e-0f3a5b1c2d3e",
    status: 500,
    version: "0123456789ab",
    log: (...parts) => lines.push(parts.join(" ")),
  });
  assert.equal(details(lines[0]).request, "GET /api/photos/:id");
  assert.doesNotMatch(lines[0], /private|8e0b0a52/);
});
