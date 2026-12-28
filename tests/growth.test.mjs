import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openStore } from "../server/store.mjs";
function registerVerified(store, name) {
  const account = {
    name,
    email: `${name}@example.invalid`,
    password: "test-password-123",
  };
  const delivery = store.register(account);
  store.verifyEmail({ token: delivery.token, password: account.password });
  return store.authenticate(store.login(account).token);
}

test("aggregation is complete even after bounded histories exceed 500 entries", () => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-growth-"));
  const path = join(dir, "test.sqlite");
  const store = openStore(path);
  let db;
  try {
    const a = registerVerified(store, "A");
    const b = registerVerified(store, "B");
    const invite = store.mutate(a, a, "none", "/api/pair/invite", "POST", {});
    store.mutate(b, b, "none", "/api/pair/join", "POST", { code: invite.code });
    const pair = store.dashboard(a).pair.id,
      day = new Date().toISOString().slice(0, 10);
    db = new DatabaseSync(path);
    db.exec("PRAGMA foreign_keys=ON; BEGIN");
    const insert = db.prepare(
      "INSERT INTO workouts(id,user_id,pair_id,kind,minutes,date) VALUES(?,?,?,?,?,?)",
    );
    for (let i = 0; i < 520; i++) {
      insert.run("a" + i, a, i % 2 === 0 ? pair : null, "Walk", 2, day);
      insert.run("b" + i, b, null, "Walk", 3, day);
    }
    db.exec("COMMIT");
    const av = store.dashboard(a),
      bv = store.dashboard(b);
    assert.equal(av.workouts.length, 500);
    assert.equal(bv.workouts.length, 760);
    assert.equal(
      av.activityTotals.reduce((sum, w) => sum + w.minutes, 0),
      1040,
    );
    assert.equal(
      bv.activityTotals
        .filter((w) => w.ownerId === a)
        .reduce((sum, w) => sum + w.minutes, 0),
      520,
    );
    assert.equal(
      bv.activityTotals
        .filter((w) => w.ownerId === b)
        .reduce((sum, w) => sum + w.minutes, 0),
      1560,
    );
    assert.equal(
      av.activityTotals.some((w) => w.ownerId === b),
      false,
    );
    assert.equal(store.exportOwn(a).workouts.length, 520);
  } finally {
    db?.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("habit and revision migrations preserve pre-existing data on reopening", () => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-migrate-")),
    path = join(dir, "migration.sqlite");
  let store = openStore(path);
  let db;
  try {
    const a = registerVerified(store, "A");
    const date = new Date().toISOString().slice(0, 10);
    store.mutate(a, a, "none", "/api/workouts", "POST", {
      kind: "Walk",
      minutes: 37,
      date,
      shared: false,
    });
    store.close();
    store = null;
    db = new DatabaseSync(path);
    db.exec(
      "DROP TABLE routine_entries; DROP TABLE personal_goals; DROP TABLE pair_day_goals; DROP TABLE profile_preferences; ALTER TABLE dates DROP COLUMN schedule_revision; DROP TABLE weights; CREATE TABLE weights (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kg REAL NOT NULL, date TEXT NOT NULL) STRICT;",
    );
    db.prepare("INSERT INTO weights VALUES(?,?,?,?)").run(
      "legacy-weight",
      a,
      84.123,
      date,
    );
    db.close();
    db = null;
    store = openStore(path);
    const data = store.dashboard(a);
    assert.equal(data.workouts[0].minutes, 37);
    assert.equal(data.me.personalGoalMinutes, null);
    assert.equal(data.me.setupComplete, true);
    assert.equal(data.me.timeZone, null);
    assert.equal(data.weights[0].kg, 84.123);
    assert.equal(data.weights[0].id, "legacy-weight");
    db = new DatabaseSync(path);
    assert.equal(
      db.prepare("SELECT grams FROM weights WHERE id=?").get("legacy-weight")
        .grams,
      84123,
    );
    db.close();
    db = null;
    assert.deepEqual(data.routines, []);
    store.mutate(a, a, "none", "/api/routines", "POST", {
      kind: "rest",
      date,
      checked: true,
      shared: false,
    });
    assert.equal(store.dashboard(a).routines[0].checked, true);
  } finally {
    db?.close();
    store?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("legacy personal goals and connected days survive migration without being shared", () => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-goal-migration-"));
  const path = join(dir, "migration.sqlite");
  let store = openStore(path);
  let db;
  try {
    const a = registerVerified(store, "A");
    const b = registerVerified(store, "B");
    const invite = store.mutate(a, a, "none", "/api/pair/invite", "POST", {});
    store.mutate(b, b, "none", "/api/pair/join", "POST", { code: invite.code });
    const pair = store.dashboard(a).pair.id;
    store.mutate(a, a, pair, "/api/personal-goal", "POST", { minutes: 90 });
    store.mutate(a, a, pair, "/api/pair/goal", "POST", {
      goalDays: 3,
      reunionDate: null,
    });
    store.close();
    store = null;
    db = new DatabaseSync(path);
    db.exec(`
      ALTER TABLE personal_goals DROP COLUMN pair_id;
      ALTER TABLE personal_goals DROP COLUMN weight_goal_grams;
      ALTER TABLE pairs DROP COLUMN goal_enabled;
      ALTER TABLE pairs DROP COLUMN goal_updated_at;
    `);
    db.close();
    db = null;
    store = openStore(path);
    const before = store.dashboard(a);
    assert.equal(before.me.personalGoalMinutes, 90);
    assert.equal(before.me.personalGoalShared, false);
    assert.equal(before.me.weightGoalKg, null);
    assert.equal(before.pair.goalDays, 3);
    assert.equal(before.pair.goalUpdatedAt, null);
    assert.equal(store.dashboard(b).pair.partner.sharedGoalMinutes, null);
    store.mutate(a, a, pair, "/api/personal-goal", "POST", {
      minutes: 90,
      shared: true,
    });
    store.mutate(a, a, pair, "/api/weight-goal", "POST", { kg: 84.123 });
    store.close();
    store = null;
    db = new DatabaseSync(path);
    assert.equal(
      db
        .prepare("SELECT weight_goal_grams FROM personal_goals WHERE user_id=?")
        .get(a).weight_goal_grams,
      84123,
    );
    db.close();
    db = null;
    store = openStore(path);
    assert.equal(store.dashboard(a).me.weightGoalKg, 84.123);
    assert.equal(store.dashboard(b).pair.partner.sharedGoalMinutes, 90);
  } finally {
    db?.close();
    store?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("encouragement daily limit applies only to the current sender and pair", () => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-signal-limit-"));
  const path = join(dir, "limit.sqlite");
  const store = openStore(path);
  let db;
  try {
    const a = registerVerified(store, "A");
    const b = registerVerified(store, "B");
    const invite = store.mutate(a, a, "none", "/api/pair/invite", "POST", {});
    store.mutate(b, b, "none", "/api/pair/join", "POST", { code: invite.code });
    const pair = store.dashboard(a).pair.id;
    db = new DatabaseSync(path);
    const insert = db.prepare(
      "INSERT INTO encouragements(id,pair_id,user_id,text,date) VALUES(?,?,?,?,?)",
    );
    for (let i = 0; i < 10; i++)
      insert.run(
        `signal-${i}`,
        pair,
        a,
        "High Five! 🙌",
        new Date(Date.now() - (i + 2) * 60000).toISOString(),
      );
    assert.throws(
      () =>
        store.mutate(a, a, pair, "/api/encouragements", "POST", {
          text: "High Five! 🙌",
        }),
      { status: 429 },
    );
    assert.equal(store.dashboard(b).encouragements.length, 10);
    store.mutate(b, b, pair, "/api/encouragements", "POST", {
      text: "High Five! 🙌",
    });
    assert.equal(store.dashboard(a).encouragements.length, 11);
    db.prepare("UPDATE encouragements SET date=? WHERE id=?").run(
      new Date(Date.now() - 25 * 3600000).toISOString(),
      "signal-9",
    );
    store.mutate(a, a, pair, "/api/encouragements", "POST", {
      text: "High Five! 🙌",
    });
    assert.equal(store.dashboard(b).encouragements.length, 12);
  } finally {
    db?.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
