import { test } from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.mjs";

const password = "Synthetic-pass-123";
const today = new Date().toISOString().slice(0, 10);
const submission = (n) => String(n).padStart(32, "0");
function couple(t) {
  const store = openStore(":memory:");
  t.after(() => store.close());
  const account = (name) => {
    const email = `${name}@example.test`;
    const { token } = store.register({ name, email, password });
    store.verifyEmail({ token, password });
    const uid = store.authenticate(store.login({ email, password }).token);
    return {
      uid,
      view: () => store.dashboard(uid),
      post: (path, body) =>
        store.mutate(
          uid,
          uid,
          store.dashboard(uid).pair?.id ?? "none",
          "/api" + path,
          "POST",
          body,
        ),
    };
  };
  const a = account("a"),
    b = account("b");
  b.post("/pair/join", { code: a.post("/pair/invite", {}).code });
  return { a, b };
}
const conflict = (action) =>
  assert.throws(action, (error) => error.status === 409);

test("repeating a submission after a lost response never duplicates an entry", (t) => {
  const { a, b } = couple(t);
  const future = new Date(Date.now() + 864e5).toISOString();
  const entries = [
    [
      "/workouts",
      "workouts",
      { kind: "Walk", minutes: 30, date: today, shared: true },
    ],
    ["/weights", "weights", { kg: 70.5, date: today }],
    ["/dates", "dates", { title: "Phone walk", date: future, minutes: 20 }],
    ["/meals", "meals", { title: "Soup", date: today, notes: "" }],
    ["/encouragements", "encouragements", { text: "You've got this." }],
  ];
  entries.forEach(([path, collection, body], i) => {
    const id = submission(i);
    a.post(path, { ...body, id });
    // The identical retry is accepted, including within the encouragement interval.
    a.post(path, { ...body, id });
    assert.deepEqual(
      a.view()[collection].map((entry) => entry.id),
      [id],
    );
  });
  assert.equal(a.view().meals[0].state, "planned");
  const workout = entries[0][2];
  conflict(() =>
    a.post("/workouts", { ...workout, minutes: 31, id: submission(0) }),
  );
  conflict(() => b.post("/workouts", { ...workout, id: submission(0) }));
  assert.equal(a.view().workouts[0].minutes, 30);
});
test("submission identifiers are optional and strictly validated", (t) => {
  const { a } = couple(t);
  const workout = { kind: "Walk", minutes: 5, date: today, shared: false };
  a.post("/workouts", workout);
  a.post("/workouts", workout);
  assert.equal(a.view().workouts.length, 2);
  for (const id of ["short", 7, null, "Z".repeat(32)])
    assert.throws(
      () => a.post("/workouts", { ...workout, id }),
      (error) => error.status === 400,
    );
});
test("a proposal can no longer be accepted once its time has passed", (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const { a, b } = couple(t);
  a.post("/dates", {
    title: "Phone walk",
    date: new Date(start + 3600000).toISOString(),
    minutes: 30,
  });
  const [proposal] = b.view().dates;
  const respond = (action, extra = {}) =>
    b.post("/dates/" + proposal.id, {
      action,
      expectedDate: proposal.date,
      expectedRevision: proposal.scheduleRevision,
      ...extra,
    });
  t.mock.timers.setTime(start + 2 * 3600000);
  conflict(() => respond("accept"));
  respond("reschedule", {
    date: new Date(start + 5 * 3600000).toISOString(),
    minutes: 30,
  });
  assert.equal(a.view().dates[0].status, "proposed");
});
