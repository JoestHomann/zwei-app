import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./index.mjs";
const date = new Date().toISOString().slice(0, 10);
const sportDate = new Date(Date.now() + 3600000).toISOString();
const messageToken = (message) => new URL(message.link).hash.split("=")[1];
test("actual HTTP couple flows and privacy", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-backend-"));
  const mail = [];
  const server = createApp({
    dbPath: join(dir, "test.sqlite"),
    registrationCode: "test-code",
    mailOrigin: "https://zwei.example.test",
    sendMail: (message) => mail.push(message),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const client = () => {
    let cookie = "",
      context = {};
    const request = async (
      path,
      body,
      method = body === undefined ? "GET" : "POST",
      override = {},
    ) => {
      const r = await fetch(base + path, {
        method,
        headers: {
          cookie,
          origin: base,
          "content-type": "application/json",
          ...context,
          ...override,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const next = r.headers.get("set-cookie");
      if (next) cookie = next.split(";")[0];
      const data = await r.json();
      return { status: r.status, data };
    };
    return {
      request,
      dashboard: async () => {
        const { status, data } = await request("/api/dashboard");
        assert.equal(status, 200);
        context = {
          "X-Zwei-Actor": data.me.id,
          "X-Zwei-Pair": data.pair?.id ?? "none",
        };
        return data;
      },
    };
  };
  const a = client(),
    b = client(),
    c = client();
  for (const [x, name] of [
    [a, "A"],
    [b, "B"],
    [c, "C"],
  ]) {
    assert.equal(
      (
        await x.request("/api/register", {
          name,
          email: name + "@example.invalid",
          password: "Test-password-123",
          code: "wrong",
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await x.request("/api/register", {
          name,
          email: name + "@example.invalid",
          password: "Test-password-123",
          code: "test-code",
        })
      ).status,
      200,
    );
    assert.equal((await x.request("/api/dashboard")).status, 401);
    assert.equal(
      (
        await x.request("/api/verify-email", {
          token: messageToken(mail.at(-1)),
          password: "Test-password-123",
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await x.request("/api/login", {
          email: name + "@example.invalid",
          password: "Test-password-123",
        })
      ).status,
      200,
    );
    await x.dashboard();
  }
  const invite = await a.request("/api/pair/invite", {});
  assert.equal(invite.status, 200);
  assert.equal(
    (await b.request("/api/pair/join", { code: invite.data.code })).status,
    200,
  );
  assert.equal(
    (await c.request("/api/pair/join", { code: invite.data.code })).status,
    409,
  );
  assert.equal(
    (
      await a.request("/api/workouts", {
        kind: "Walk",
        minutes: 30,
        date,
        shared: true,
      })
    ).status,
    409,
  );
  const da = await a.dashboard(),
    db = await b.dashboard();
  assert.equal(da.pair.partner.id, db.me.id);
  assert.equal(da.me.setupComplete, false);
  assert.equal(da.me.timeZone, null);
  assert.equal(
    (await a.request("/api/profile/setup", { completed: true })).status,
    200,
  );
  assert.equal((await a.dashboard()).me.setupComplete, true);
  assert.equal(
    (await a.request("/api/profile/setup", { completed: false })).status,
    200,
  );
  assert.equal((await a.dashboard()).me.setupComplete, false);
  assert.equal(
    (await a.request("/api/profile/setup", { completed: "yes" })).status,
    400,
  );
  assert.equal(
    (
      await c.request("/api/profile/time-zone", {
        timeZone: "Europe/Berlin",
        shared: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await a.request("/api/profile/time-zone", {
        timeZone: "Bad/Zone",
        shared: false,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await a.request("/api/profile/time-zone", {
        timeZone: "Europe/Berlin",
        shared: false,
      })
    ).status,
    200,
  );
  assert.equal((await a.dashboard()).me.timeZone, "Europe/Berlin");
  assert.equal((await b.dashboard()).pair.partner.timeZone, null);
  assert.equal(
    (
      await a.request("/api/profile/time-zone", {
        timeZone: "Europe/Berlin",
        shared: true,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).pair.partner.timeZone, "Europe/Berlin");
  assert.equal(
    (
      await a.request("/api/profile/time-zone", {
        timeZone: null,
        shared: false,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).pair.partner.timeZone, null);
  assert.equal(
    (
      await a.request("/api/profile/time-zone", {
        timeZone: "Europe/Berlin",
        shared: true,
      })
    ).status,
    200,
  );
  assert.equal(
    Object.hasOwn((await b.dashboard()).pair.partner, "setupComplete"),
    false,
  );
  assert.equal(da.pair.goalMinutes, null);
  assert.equal(da.pair.goalUpdatedAt, null);
  assert.equal(
    (await c.request("/api/personal-goal", { minutes: 45, shared: true }))
      .status,
    409,
  );
  assert.equal((await a.request("/api/profile", { name: "   " })).status, 400);
  assert.equal(
    (await a.request("/api/profile", { name: " A Updated " })).status,
    200,
  );
  assert.equal((await a.dashboard()).me.name, "A Updated");
  assert.equal((await b.dashboard()).pair.partner.name, "A Updated");
  for (const [shared, minutes] of [
    [true, 30],
    [false, 20],
  ]) {
    assert.equal(
      (
        await a.request("/api/workouts", {
          kind: "Walk",
          minutes,
          date,
          shared,
        })
      ).status,
      200,
    );
  }
  assert.equal((await a.request("/api/weights", { kg: 88, date })).status, 200);
  assert.equal(
    (await a.request("/api/personal-goal", { minutes: 90 })).status,
    200,
  );
  assert.equal((await b.dashboard()).pair.partner.sharedGoalMinutes, null);
  assert.equal(
    (await a.request("/api/weight-goal", { kg: 84.123 })).status,
    200,
  );
  assert.equal((await a.dashboard()).me.weightGoalKg, 84.123);
  assert.equal(
    (await a.request("/api/weight-goal", { kg: "84.123" })).status,
    400,
  );
  assert.equal((await a.request("/api/weight-goal", { kg: null })).status, 200);
  assert.equal((await a.dashboard()).me.weightGoalKg, null);
  assert.equal((await a.request("/api/weight-goal", { kg: 84.5 })).status, 200);
  assert.equal(
    (
      await a.request("/api/personal-goal", {
        minutes: 90,
        shared: true,
        expected: { minutes: 90, shared: false },
      })
    ).status,
    200,
  );
  const sharedGoalView = await b.dashboard();
  assert.equal(sharedGoalView.pair.partner.sharedGoalMinutes, 90);
  assert.equal(sharedGoalView.me.personalGoalMinutes, null);
  assert.equal(sharedGoalView.me.weightGoalKg, null);
  assert.equal(
    Object.hasOwn(sharedGoalView.pair.partner, "weightGoalKg"),
    false,
  );
  assert.equal(
    sharedGoalView.activityTotals.reduce((sum, w) => sum + w.minutes, 0),
    30,
  );
  assert.equal(
    (await a.request("/api/personal-goal", { minutes: 90, shared: false }))
      .status,
    200,
  );
  assert.equal((await b.dashboard()).pair.partner.sharedGoalMinutes, null);
  assert.equal(
    (
      await a.request("/api/personal-goal", {
        minutes: 100,
        shared: true,
        expected: { minutes: 90, shared: true },
      })
    ).status,
    409,
  );
  assert.equal(
    (await a.request("/api/personal-goal", { minutes: null, shared: true }))
      .status,
    200,
  );
  assert.equal((await a.dashboard()).me.personalGoalShared, false);
  assert.equal(
    (await a.request("/api/personal-goal", { minutes: 90, shared: true }))
      .status,
    200,
  );
  assert.equal((await a.dashboard()).me.weightGoalKg, 84.5);
  assert.equal(
    (await b.request("/api/pair/goal", { goalMinutes: 150, reunionDate: null }))
      .status,
    200,
  );
  assert.equal((await a.dashboard()).pair.goalMinutes, 150);
  assert.equal(
    (
      await b.request("/api/pair/goal", {
        goalMinutes: null,
        reunionDate: null,
      })
    ).status,
    200,
  );
  assert.equal((await a.dashboard()).pair.goalMinutes, null);
  assert.ok((await a.dashboard()).pair.goalUpdatedAt);
  assert.equal(
    (
      await a.request("/api/pair/goal", {
        goalMinutes: 210,
        reunionDate: null,
        goalDays: 3,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await a.request("/api/routines", {
        kind: "rest",
        date,
        checked: true,
        shared: false,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).routines.length, 0);
  assert.equal((await b.dashboard()).pair.connectedDays.length, 0);
  assert.equal((await b.dashboard()).pair.goalDays, 3);
  assert.equal(
    (
      await a.request("/api/routines", {
        kind: "rest",
        date,
        checked: true,
        shared: true,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).routines[0].kind, "rest");
  assert.equal(
    (
      await b.request("/api/routines", {
        kind: "movement",
        date,
        checked: true,
        shared: true,
      })
    ).status,
    200,
  );
  assert.deepEqual((await b.dashboard()).pair.connectedDays, [date]);
  const sharedRoutines = (await b.dashboard()).routines;
  const aRoutine = sharedRoutines.find((entry) => entry.ownerId === da.me.id);
  const bRoutine = sharedRoutines.find((entry) => entry.ownerId === db.me.id);
  assert.equal(
    (await b.request("/api/routines/revoke", { id: aRoutine.id })).status,
    200,
  );
  assert.equal(
    (await b.dashboard()).routines.find((entry) => entry.id === aRoutine.id)
      .shared,
    true,
  );
  assert.equal(
    (await b.request("/api/routines/revoke", { id: bRoutine.id })).status,
    200,
  );
  const privateRoutine = (await b.dashboard()).routines.find(
    (entry) => entry.id === bRoutine.id,
  );
  assert.equal(privateRoutine.checked, true);
  assert.equal(privateRoutine.shared, false);
  assert.equal((await a.dashboard()).pair.connectedDays.length, 0);
  assert.equal(
    (
      await b.request("/api/routines", {
        kind: "movement",
        date,
        checked: true,
        shared: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (await a.request("/api/routines/revoke", { id: null })).status,
    200,
  );
  const afterBulk = (await a.dashboard()).routines;
  assert.equal(
    afterBulk.find((entry) => entry.id === aRoutine.id).checked,
    true,
  );
  assert.equal(
    afterBulk.find((entry) => entry.id === aRoutine.id).shared,
    false,
  );
  assert.equal(
    afterBulk.find((entry) => entry.id === bRoutine.id).shared,
    true,
  );
  // A's shared workout and B's shared routine still connect this day.
  assert.deepEqual((await b.dashboard()).pair.connectedDays, [date]);
  assert.equal(
    (
      await a.request("/api/routines", {
        kind: "rest",
        date,
        checked: true,
        shared: true,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).me.personalGoalMinutes, null);
  assert.equal((await a.dashboard()).me.personalGoalMinutes, 90);
  assert.equal(
    (
      await b.request("/api/routines", {
        kind: "movement",
        date,
        checked: true,
        shared: false,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).pair.connectedDays.length, 0);
  assert.equal((await a.dashboard()).routines.length, 1);
  assert.equal(
    (
      await a.request("/api/routines", {
        kind: "rest",
        date,
        checked: false,
        shared: true,
      })
    ).status,
    400,
  );

  assert.equal(
    (await a.request("/api/journey", { startDay: date, targetMinutes: 100 }))
      .status,
    200,
  );
  const partner = await b.dashboard();
  assert.equal(partner.pair.journey.totalMinutes, 30);
  assert.equal(
    (
      await a.request("/api/workouts/" + partner.workouts[0].id, {
        shared: false,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).workouts.length, 0);
  assert.equal((await b.dashboard()).pair.journey.totalMinutes, 0);
  assert.equal(
    (
      await a.request("/api/workouts/" + partner.workouts[0].id, {
        shared: true,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).workouts.length, 1);
  assert.equal(
    (await a.request("/api/logout", {}, "POST", { "X-Zwei-Actor": "stale" }))
      .status,
    409,
  );
  assert.equal(
    (
      await a.request("/api/export", undefined, "GET", {
        "X-Zwei-Pair": "none",
      })
    ).status,
    409,
  );
  assert.equal(
    (await a.request("/api/weights", { kg: 89, date: "9999-12-31" })).status,
    400,
  );
  assert.equal(partner.workouts.length, 1);
  assert.equal(partner.weights.length, 0);
  assert.equal(partner.activityTotals.length, 1);
  assert.equal(partner.activityTotals[0].minutes, 30);
  const { id: workoutId, kind, minutes, shared } = partner.workouts[0];
  const workoutPath = "/api/workouts/" + workoutId;
  const edit = {
    kind: "Cycling",
    minutes: 45,
    date,
    expected: { kind, minutes, date, shared },
  };
  assert.equal((await b.request(workoutPath, edit)).status, 404);
  assert.equal(
    (await a.request(workoutPath, { ...edit, minutes: 0 })).status,
    400,
  );
  assert.equal(
    (await a.request(workoutPath, { ...edit, date: "2024-02-31" })).status,
    400,
  );
  assert.equal((await a.request(workoutPath, edit)).status, 200);
  assert.equal((await a.request(workoutPath, edit)).status, 409);
  const updatedPartner = await b.dashboard();
  assert.equal(updatedPartner.workouts.length, 1);
  assert.equal(updatedPartner.workouts[0].id, workoutId);
  assert.equal(updatedPartner.workouts[0].kind, "Cycling");
  assert.equal(updatedPartner.workouts[0].shared, true);
  assert.equal(updatedPartner.activityTotals[0].minutes, 45);
  assert.equal(updatedPartner.pair.journey.totalMinutes, 45);
  const editedOwn = await a.dashboard();
  assert.equal(
    editedOwn.activityTotals.reduce((sum, w) => sum + w.minutes, 0),
    65,
  );
  const privateWorkout = editedOwn.workouts.find((w) => !w.shared);
  const privatePath = "/api/workouts/" + privateWorkout.id;
  const privateEdit = {
    kind: "Running",
    minutes: 25,
    date,
    expected: {
      kind: privateWorkout.kind,
      minutes: privateWorkout.minutes,
      date: privateWorkout.date,
      shared: false,
    },
  };
  assert.equal((await a.request(privatePath, { shared: true })).status, 200);
  assert.equal((await a.request(privatePath, privateEdit)).status, 409);
  assert.equal((await a.request(privatePath, { shared: false })).status, 200);
  assert.equal(
    (await a.request(privatePath, { ...privateEdit, date: "2024-01-01" }))
      .status,
    200,
  );
  const privateAfter = (await a.dashboard()).workouts.find(
    (w) => w.id === privateWorkout.id,
  );
  assert.equal(privateAfter.date, "2024-01-01");
  assert.equal(privateAfter.shared, false);
  assert.equal((await b.dashboard()).workouts.length, 1);
  assert.equal(
    (
      await b.request(
        "/api/workouts/" + partner.workouts[0].id,
        undefined,
        "DELETE",
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await a.request("/api/dates", {
        title: "Together",
        date: sportDate,
        minutes: 20,
      })
    ).status,
    200,
  );
  const d = (await b.dashboard()).dates[0];
  assert.equal(
    (
      await a.request("/api/dates/" + d.id, {
        action: "accept",
        expectedDate: d.date,
        expectedRevision: d.scheduleRevision,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await b.request("/api/dates/" + d.id, {
        action: "accept",
        expectedDate: d.date,
        expectedRevision: d.scheduleRevision,
      })
    ).status,
    200,
  );
  const changedDate = new Date(Date.now() + 7200000).toISOString();
  assert.equal(
    (
      await b.request("/api/dates/" + d.id, {
        action: "reschedule",
        expectedDate: d.date,
        expectedRevision: d.scheduleRevision,
        date: changedDate,
        minutes: 25,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await a.request("/api/dates/" + d.id, {
        action: "accept",
        expectedDate: d.date,
        expectedRevision: d.scheduleRevision,
      })
    ).status,
    409,
  );
  const rescheduled = (await a.dashboard()).dates[0];
  assert.equal(rescheduled.status, "proposed");
  assert.equal(
    (
      await a.request("/api/dates/" + d.id, {
        action: "accept",
        expectedDate: rescheduled.date,
        expectedRevision: rescheduled.scheduleRevision,
      })
    ).status,
    200,
  );
  d.date = rescheduled.date;
  d.scheduleRevision = rescheduled.scheduleRevision;
  assert.equal(
    (
      await a.request("/api/dates/" + d.id, {
        action: "ready",
        expectedDate: d.date,
        expectedRevision: d.scheduleRevision,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).dates[0].readyBy.length, 1);
  assert.equal(
    (
      await a.request("/api/dates/" + d.id, {
        action: "complete",
        expectedDate: d.date,
        expectedRevision: d.scheduleRevision,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await b.request("/api/dates/" + d.id, {
        action: "cancel",
        expectedDate: d.date,
        expectedRevision: d.scheduleRevision,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await b.request("/api/dates/" + d.id, {
        action: "complete",
        expectedDate: d.date,
        expectedRevision: d.scheduleRevision,
      })
    ).status,
    200,
  );
  assert.equal((await b.dashboard()).dates[0].status, "completed");
  assert.equal(
    (await a.request("/api/meals", { title: "Salad", date, notes: "Tomato" }))
      .status,
    200,
  );
  const m = (await b.dashboard()).meals[0];
  assert.equal(
    (
      await b.request("/api/meals/" + m.id, {
        state: "cooked",
        expectedRevision: m.revision,
      })
    ).status,
    200,
  );
  assert.equal((await a.dashboard()).meals[0].partnerState, "cooked");
  assert.equal(
    (
      await b.request("/api/meals/" + m.id, {
        state: "skipped",
        expectedRevision: m.revision,
      })
    ).status,
    409,
  );
  assert.equal(
    (await b.request("/api/meals/" + m.id, undefined, "DELETE")).status,
    404,
  );
  assert.equal(
    (await a.request("/api/meals/" + m.id, undefined, "DELETE")).status,
    200,
  );
  assert.equal((await b.dashboard()).meals.length, 0);
  assert.equal(
    (await a.request("/api/encouragements", { text: "High Five! 🙌" })).status,
    200,
  );
  assert.equal(
    (await a.request("/api/encouragements", { text: "High Five! 🙌" })).status,
    429,
  );
  const signals = (await b.dashboard()).encouragements;
  assert.equal(signals.length, 1);
  assert.equal(signals[0].ownerId, da.me.id);
  assert.equal(signals[0].text, "High Five! 🙌");
  assert.equal(
    (await b.request("/api/encouragements", { text: "You've got this." }))
      .status,
    200,
  );
  assert.equal((await a.dashboard()).encouragements.length, 2);
  const own = await a.request("/api/export");
  assert.equal(own.data.me.timeZone, "Europe/Berlin");
  assert.equal(own.data.me.timeZoneShared, true);
  assert.equal(own.data.weights.length, 1);
  assert.equal(own.data.workouts.length, 2);
  assert.equal(own.data.weightGoalKg, 84.5);
  assert.equal(own.data.personalGoalMinutes, 90);
  assert.equal(own.data.personalGoalShared, true);
  assert.deepEqual(
    own.data.encouragements.map((signal) => signal.text),
    ["High Five! 🙌"],
  );
  assert.equal((await b.request("/api/export")).data.weightGoalKg, null);
  assert.equal((await a.request("/api/pair/disconnect", {})).status, 200);
  assert.equal(
    (await b.request("/api/encouragements", { text: "Hi" })).status,
    409,
  );
  assert.equal((await b.dashboard()).pair, null);
  assert.equal((await b.dashboard()).workouts.length, 0);
  assert.equal((await b.dashboard()).encouragements.length, 0);
  assert.equal((await a.dashboard()).workouts.length, 2);
  assert.equal(
    (await a.dashboard()).workouts.every((x) => !x.shared),
    true,
  );
  assert.equal((await a.dashboard()).weights.length, 1);
  const unlinked = await a.dashboard();
  assert.equal(unlinked.me.personalGoalMinutes, 90);
  assert.equal(unlinked.me.personalGoalShared, false);
  assert.equal(unlinked.me.weightGoalKg, 84.5);
  assert.equal(unlinked.me.timeZone, "Europe/Berlin");
  assert.equal(unlinked.me.timeZoneShared, false);
  assert.equal(
    (
      await a.request("/api/weights", { kg: 90, date }, "POST", {
        origin: "http://evil.invalid",
      })
    ).status,
    403,
  );
  const second = await a.request("/api/pair/invite", {});
  assert.equal(
    (await c.request("/api/pair/join", { code: second.data.code })).status,
    200,
  );
  assert.equal((await c.dashboard()).workouts.length, 0);
  assert.equal((await c.dashboard()).routines.length, 0);
  assert.equal((await c.dashboard()).pair.journey, null);
  assert.equal((await c.dashboard()).pair.connectedDays.length, 0);
  assert.equal((await c.dashboard()).pair.partner.sharedGoalMinutes, null);
  assert.equal((await c.dashboard()).pair.partner.timeZone, null);
  assert.equal((await c.dashboard()).pair.goalMinutes, null);
  assert.equal((await c.dashboard()).encouragements.length, 0);
  await a.dashboard();
  assert.equal(
    (await a.request("/api/account/delete", { password: "wrong" })).status,
    403,
  );
  assert.equal(
    (await a.request("/api/account/delete", { password: "Test-password-123" }))
      .status,
    200,
  );
  assert.equal((await a.request("/api/dashboard")).status, 401);
  assert.equal((await c.dashboard()).pair, null);
  assert.equal(
    (
      await a.request("/api/login", {
        email: "A@example.invalid",
        password: "Test-password-123",
      })
    ).status,
    401,
  );
});
test("production requires HTTPS origin and registration is closed by default", () => {
  assert.throws(
    () =>
      createApp({
        dbPath: ":memory:",
        production: true,
        origin: "http://localhost",
      }),
    /HTTPS/,
  );
});
test("production HTTP policy, cookie and account admission", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-production-"));
  const server = createApp({
    dbPath: join(dir, "test.sqlite"),
    production: true,
    origin: "https://example.invalid",
    sendMail: () => {},
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const health = await fetch(base + "/api/health");
  assert.equal(
    health.headers.get("strict-transport-security"),
    "max-age=31536000",
  );
  assert.equal(health.headers.get("cache-control"), "no-store");
  assert.equal((await health.json()).registrationEnabled, false);
  const headers = {
    origin: "https://example.invalid",
    "content-type": "application/json",
  };
  const r = await fetch(base + "/api/register", {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "Test",
      email: "t@example.invalid",
      password: "Test-password-123",
    }),
  });
  assert.equal(r.status, 403);
  const anonymous = await fetch(base + "/api/dashboard");
  assert.equal(anonymous.status, 401);
  assert.equal(
    (
      await fetch(base + "/api/register", {
        method: "POST",
        headers: { ...headers, origin: "https://foreign.invalid" },
        body: "{}",
      })
    ).status,
    403,
  );
});
test("input validation, sign-in and owner restrictions", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-validation-"));
  const mail = [];
  const server = createApp({
    dbPath: join(dir, "test.sqlite"),
    mailOrigin: "https://zwei.example.test",
    sendMail: (message) => mail.push(message),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const headers = { origin: base, "content-type": "application/json" };
  const data = {
    name: "Test",
    email: "t@example.invalid",
    password: "Test-password-123",
  };
  const post = async (path, body, more = {}) =>
    fetch(base + path, {
      method: "POST",
      headers: { ...headers, ...more },
      body: JSON.stringify(body),
    });
  assert.equal(
    (await post("/api/register", { ...data, password: "short" })).status,
    400,
  );
  const registration = await post("/api/register", data);
  assert.equal(registration.status, 200);
  assert.equal((await registration.json()).verificationRequired, true);
  assert.match(registration.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal(
    (
      await post("/api/verify-email", {
        token: messageToken(mail.at(-1)),
        password: data.password,
      })
    ).status,
    200,
  );
  const firstLogin = await post("/api/login", data);
  assert.match(
    firstLogin.headers.get("set-cookie"),
    /HttpOnly; SameSite=Strict/,
  );
  const cookie = firstLogin.headers.get("set-cookie").split(";")[0];
  const d = await (
    await fetch(base + "/api/dashboard", { headers: { cookie } })
  ).json();
  const context = { cookie, "X-Zwei-Actor": d.me.id, "X-Zwei-Pair": "none" };
  assert.equal(
    (
      await post(
        "/api/workouts",
        { kind: "Move", date: "2024-02-31", minutes: 1, shared: false },
        context,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await post(
        "/api/workouts",
        { kind: "Move", date, minutes: -1, shared: false },
        context,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await post(
        "/api/workouts",
        { kind: "Move", date, minutes: 1, shared: true },
        context,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await post(
        "/api/workouts",
        { kind: "Move", date, minutes: 1, shared: "false" },
        context,
      )
    ).status,
    400,
  );
  assert.equal((await post("/api/logout", {}, context)).status, 200);
  assert.equal(
    (await fetch(base + "/api/dashboard", { headers: { cookie } })).status,
    401,
  );
  assert.equal(
    (await post("/api/login", { ...data, password: "wrong" })).status,
    401,
  );
  const login = await post("/api/login", data);
  assert.equal(login.status, 200);
  const newer = login.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (
      await fetch(base + "/api/dashboard", {
        headers: { cookie: newer, "X-Zwei-Actor": "another-user" },
      })
    ).status,
    409,
  );
});

test("production opt-in admission sets Secure cookies; QA route is absent", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "zwei-prod-verified-"));
  const mail = [];
  const app = createApp({
    dbPath: join(dir, "test.sqlite"),
    production: true,
    origin: "https://example.invalid",
    registrationCode: "synthetic-code-1234567",
    sendMail: (message) => mail.push(message),
  });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => app.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + app.address().port;
  const headers = {
    origin: "https://example.invalid",
    "content-type": "application/json",
  };
  const body = {
    name: "Test",
    email: "safe@example.invalid",
    password: "test-password-123",
  };
  const no = await fetch(base + "/api/register", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  assert.equal(no.status, 403);
  const yes = await fetch(base + "/api/register", {
    method: "POST",
    headers,
    body: JSON.stringify({ ...body, code: "synthetic-code-1234567" }),
  });
  assert.equal(yes.status, 200);
  assert.match(yes.headers.get("set-cookie"), /Max-Age=0; Secure/);
  assert.equal((await yes.json()).verificationRequired, true);
  assert.equal(
    (
      await fetch(base + "/api/verify-email", {
        method: "POST",
        headers,
        body: JSON.stringify({
          token: messageToken(mail.at(-1)),
          password: body.password,
        }),
      })
    ).status,
    200,
  );
  const authenticated = await fetch(base + "/api/login", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  assert.match(
    authenticated.headers.get("set-cookie"),
    /HttpOnly; SameSite=Strict; Max-Age=2592000; Secure/,
  );
  assert.equal((await fetch(base + "/__qa-mobile.html")).status, 404);
  assert.equal((await fetch(base + "/__qa-mail.html")).status, 404);
  const page = await fetch(base + "/");
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  const html = await page.text();
  assert.match(html, /ZWEI · Fit together/);
  assert.match(html, /<html lang="en">/);
  const manifest = await fetch(base + "/manifest.webmanifest");
  assert.equal(manifest.status, 200);
  const manifestData = await manifest.json();
  assert.equal(manifestData.display, "standalone");
  assert.equal(manifestData.lang, "en");
});
