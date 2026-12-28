import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/index.mjs";
import { openStore } from "../server/store.mjs";
import { metersOf, minutesOf } from "../server/imports.mjs";

const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const run = {
  type: "Outdoor Run",
  start: `${day}T07:30:00+01:00`,
  duration: "32 min",
  calories: "280,4 kcal",
};
const account = (name) => ({
  name,
  email: `${name}@example.invalid`,
  password: "test-password-123",
});
function person(store, name) {
  const link = store.register(account(name));
  store.verifyEmail({ token: link.token, password: "test-password-123" });
  const id = store.authenticate(store.login(account(name)).token);
  const view = () => store.dashboard(id);
  return {
    id,
    view,
    send: (path, body = {}, verb = "POST") =>
      store.mutate(
        id,
        id,
        view().pair?.id ?? "none",
        "/api" + path,
        verb,
        body,
      ),
  };
}
function setup(t, options) {
  const store = openStore(":memory:", options);
  t.after(() => store.close());
  return { store, a: person(store, "Lena"), b: person(store, "Tom") };
}

test("a duration is understood in the forms Shortcuts can send", () => {
  for (const [value, minutes] of [
    [1920, 32],
    ["1920.4", 32],
    ["32 min", 32],
    ["32,5 Min.", 33],
    ["1 hr 5 min", 65],
    ["1 Std. 5 Min.", 65],
    ["1:05:10", 65],
    ["32:10", 32],
    [20, 1],
  ])
    assert.equal(minutesOf(value), minutes, String(value));
  for (const value of ["", "soon", null, undefined, 90000, {}])
    assert.throws(() => minutesOf(value), { status: 400 });
});

test("an import adds private workouts once and only for its owner", (t) => {
  const { store, a, b } = setup(t);
  b.send("/pair/join", { code: a.send("/pair/invite").code });
  const { token } = a.send("/import-token");
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.equal(JSON.stringify(a.view()).includes(token), false);

  assert.deepEqual(store.importWorkout(token, run), {
    added: true,
    kind: "Running",
    minutes: 32,
    date: day,
  });
  assert.equal(store.importWorkout(token, run).added, false);
  // The same moment written with another offset is the same workout.
  const utc = { ...run, start: `${day}T06:30:00Z` };
  assert.equal(store.importWorkout(token, utc).added, false);
  const [workout] = a.view().workouts;
  assert.equal(a.view().workouts.length, 1);
  assert.equal(workout.kcal, 280);
  assert.equal(workout.shared, false);
  assert.ok(workout.imported);
  assert.equal(b.view().workouts.length, 0);
  assert.equal(b.view().workoutImport, null);
  assert.ok(a.view().workoutImport.usedAt);

  a.send(`/workouts/${workout.id}`, { shared: true });
  assert.equal("imported" in b.view().workouts[0], false);
  // A deleted workout does not come back.
  a.send(`/workouts/${workout.id}`, {}, "DELETE");
  assert.equal(store.importWorkout(token, run).added, false);
  assert.equal(a.view().workouts.length, 0);
});

test("a workout already recorded in ZWEI is not added again", (t) => {
  const { store, a } = setup(t);
  const { token } = a.send("/import-token");
  a.send("/workouts", {
    kind: "Running",
    minutes: 30,
    date: day,
    shared: false,
  });
  assert.equal(store.importWorkout(token, run).added, false);
  // A second run of similar length on the same day is a different one.
  const second = { ...run, start: `${day}T10:30:00+01:00` };
  assert.equal(store.importWorkout(token, second).added, true);
  const third = { ...run, type: "Rowing", start: `${day}T09:30:00+01:00` };
  assert.equal(store.importWorkout(token, third).kind, "Other");
  assert.equal(
    a.view().workouts.find((w) => w.kind === "Other").note,
    "Rowing",
  );
});

test("a distance needs a unit", (t) => {
  for (const [value, meters] of [
    ["5.23 km", 5230],
    ["5,230 km", 5230],
    ["5.230 m", 5230],
    ["5,230.4 m", 5230],
    ["5230 m", 5230],
    ["3 mi", 4828],
    ["5230", null],
    [5.23, null],
    ["12 min", null],
    [undefined, null],
  ])
    assert.equal(metersOf(value), meters, String(value));
  const { store, a } = setup(t);
  const { token } = a.send("/import-token");
  store.importWorkout(token, { ...run, distance: "5,23 km" });
  const [{ meters, seconds, hasRoute }] = a.view().workouts;
  assert.deepEqual([meters, seconds, hasRoute], [5230, 1920, 0]);
});

test("an activity from a file is added once, also next to Apple Health", (t) => {
  const { store, a } = setup(t);
  const { token } = a.send("/import-token");
  const entry = {
    id: "a".repeat(32),
    kind: "Running",
    minutes: 31,
    date: day,
    shared: false,
    startedAt: `${day}T06:30:20.000Z`,
    track: { seconds: 1860, meters: 5230, route: ["_p~iF~ps|U_ulLnnqC"] },
  };
  a.send("/workouts", entry);
  // A repeated submission after a lost response succeeds.
  a.send("/workouts", entry);
  assert.throws(() => a.send("/workouts", { ...entry, id: "b".repeat(32) }), {
    status: 409,
  });
  assert.equal(store.importWorkout(token, run).added, false);
  assert.equal(a.view().workouts.length, 1);
  // Deleted on purpose: only the person can bring it back, not the shortcut.
  a.send(`/workouts/${entry.id}`, {}, "DELETE");
  assert.equal(store.importWorkout(token, run).added, false);
  a.send("/workouts", { ...entry, id: "b".repeat(32) });
  assert.equal(a.view().workouts.length, 1);
  assert.throws(
    () => a.send("/workouts", { ...entry, id: "c".repeat(32), startedAt: "x" }),
    { status: 400 },
  );
  assert.equal(a.view().workouts.length, 1);
});

test("an imported workout counts towards the weekly goal", (t) => {
  const news = [];
  const { store, a, b } = setup(t, { onNews: (item) => news.push(item.text) });
  b.send("/pair/join", { code: a.send("/pair/invite").code });
  a.send("/personal-goal", { minutes: 30, shared: false, resultShared: true });
  const { token } = a.send("/import-token");
  store.importWorkout(token, run);
  assert.deepEqual(news, ["Lena reached the weekly goal."]);
});

test("invalid workouts are refused", (t) => {
  const { store, a } = setup(t);
  const { token } = a.send("/import-token");
  for (const change of [
    { start: day },
    { start: `${day}T07:30` },
    { start: new Date(Date.now() + 36e5).toISOString() },
    { start: "2026-02-31T07:30:00Z" },
    { type: "" },
    { duration: undefined },
  ])
    assert.throws(() => store.importWorkout(token, { ...run, ...change }), {
      status: 400,
    });
  // Unclear calories are estimated instead.
  store.importWorkout(token, { ...run, calories: "1200 kJ" });
  assert.notEqual(a.view().workouts[0].kcal, 1200);
});

test("the key opens one endpoint only and can be revoked", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-import-"));
  const dbPath = join(dir, "zwei.sqlite");
  const setupStore = openStore(dbPath);
  const a = person(setupStore, "Lena");
  const { token } = a.send("/import-token");
  const app = createApp({
    dbPath,
    mailOrigin: "http://127.0.0.1",
    sendMail: async () => {},
  });
  await new Promise((done) => app.listen(0, "127.0.0.1", done));
  t.after(async () => {
    await new Promise((done) => app.close(done));
    setupStore.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${app.address().port}/api`;
  const call = (path, key, options = {}) =>
    fetch(base + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify(run),
      ...options,
    });
  const added = await call("/import/workouts", token);
  assert.equal(added.status, 200);
  assert.equal((await added.json()).added, true);
  // Nothing else accepts the key, and it is not accepted in the address.
  assert.equal((await call("/workouts", token)).status, 403);
  assert.equal(
    (await call("/dashboard", token, { method: "GET", body: undefined }))
      .status,
    401,
  );
  assert.equal((await call(`/import/workouts?token=${token}`)).status, 401);
  assert.equal((await call("/import/workouts/", token)).status, 403);

  const next = a.send("/import-token").token;
  assert.equal((await call("/import/workouts", token)).status, 401);
  assert.equal((await call("/import/workouts", next)).status, 200);
  a.send("/import-token", {}, "DELETE");
  assert.equal((await call("/import/workouts", next)).status, 401);

  const last = a.send("/import-token").token;
  const reset = setupStore.requestRecovery({ email: "Lena@example.invalid" });
  setupStore.resetPassword({
    token: reset.token,
    password: "another-password-1",
    passwordConfirmation: "another-password-1",
  });
  assert.equal((await call("/import/workouts", last)).status, 401);
  let status;
  for (let i = 0; i < 20; i++)
    ({ status } = await call("/import/workouts", "0".repeat(64)));
  assert.equal(status, 429);
});
