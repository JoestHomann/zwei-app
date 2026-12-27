import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openStore } from "../server/store.mjs";

test("aggregation is complete even after bounded histories exceed 500 entries", () => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-growth-"));
  const path = join(dir, "test.sqlite");
  const store = openStore(path);
  let db;
  try {
    const a = store.authenticate(
      store.register({
        name: "A",
        email: "a@example.invalid",
        password: "test-password-123",
      }),
    );
    const b = store.authenticate(
      store.register({
        name: "B",
        email: "b@example.invalid",
        password: "test-password-123",
      }),
    );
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
    const a = store.authenticate(
      store.register({
        name: "A",
        email: "a@example.invalid",
        password: "test-password-123",
      }),
    );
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
      "DROP TABLE routine_entries; DROP TABLE personal_goals; DROP TABLE pair_day_goals; ALTER TABLE dates DROP COLUMN schedule_revision;",
    );
    db.close();
    db = null;
    store = openStore(path);
    const data = store.dashboard(a);
    assert.equal(data.workouts[0].minutes, 37);
    assert.equal(data.me.personalGoalMinutes, null);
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
