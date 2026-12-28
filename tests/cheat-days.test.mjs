import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.mjs";
import { cheatWeek, shiftDay } from "../web/diary.mjs";
import { localDay } from "../web/domain.mjs";
import { newNutritionState, nutritionView } from "../web/nutrition.mjs";

const at = (iso) => ({ now: Date.parse(iso), apis: ["Date"] });
function person(store, name) {
  const account = {
    name,
    email: `${name}@example.invalid`,
    password: "test-password-123",
  };
  const { token } = store.register(account);
  store.verifyEmail({ token, password: account.password });
  const uid = store.authenticate(store.login(account).token);
  const view = () => store.dashboard(uid);
  const send = (path, body = {}) =>
    store.mutate(
      uid,
      uid,
      view().pair?.id ?? "none",
      "/api" + path,
      "POST",
      body,
    );
  return {
    view,
    send,
    cheat: (date, active = true) => send("/cheat-day", { date, active }),
    exported: () => store.exportOwn(uid),
  };
}
const refused = (work, status) => assert.throws(work, { status });

test("one cheat day a week, private and only on the day itself", (t) => {
  // A Wednesday.
  t.mock.timers.enable(at("2026-03-04T12:00:00Z"));
  const store = openStore(":memory:");
  t.after(() => store.close());
  const [a, b] = [person(store, "a"), person(store, "b")];
  b.send("/pair/join", { code: a.send("/pair/invite").code });

  a.cheat("2026-03-04");
  a.cheat("2026-03-04");
  assert.deepEqual(a.view().cheatDays, ["2026-03-04"]);
  assert.deepEqual(b.view().cheatDays, []);
  assert.deepEqual(a.exported().cheatDays, ["2026-03-04"]);
  // Taken back on the same day, also when the request is repeated.
  a.cheat("2026-03-04", false);
  a.cheat("2026-03-04", false);
  assert.deepEqual(a.view().cheatDays, []);
  a.cheat("2026-03-04");

  t.mock.timers.setTime(Date.parse("2026-03-08T12:00:00Z"));
  refused(() => a.cheat("2026-03-08"), 409);
  refused(() => a.cheat("2026-03-08", false), 409);
  refused(() => a.cheat("2026-03-04", false), 400);
  b.cheat("2026-03-08");
  t.mock.timers.setTime(Date.parse("2026-03-09T12:00:00Z"));
  a.cheat("2026-03-09");
  assert.deepEqual(a.view().cheatDays, ["2026-03-09", "2026-03-04"]);

  refused(() => b.cheat("2026-03-12"), 400);
  refused(() => b.cheat("2026-03-01"), 400);
  refused(() => b.cheat("2026-03-09", "yes"), 400);
  refused(() => b.cheat(undefined), 400);
});

test("the week runs from Monday to Sunday", () => {
  const sunday = new Date(2026, 2, 8, 23);
  const monday = new Date(2026, 2, 9, 0, 5);
  assert.deepEqual(cheatWeek(["2026-03-04"], sunday), {
    used: "2026-03-04",
    opens: "tomorrow",
  });
  assert.deepEqual(cheatWeek(["2026-03-04"], monday), {
    used: null,
    opens: "in 7 days",
  });
});

test("the diary shows whether the cheat day is open, running or used", (t) => {
  t.mock.timers.enable(at("2026-03-05T12:00:00Z"));
  const today = localDay();
  const yesterday = shiftDay(today, -1);
  const posts = [
    {
      id: "p",
      title: "Pizza",
      slot: "dinner",
      date: today,
      createdAt: today + "T10:00:00.000Z",
      energy: 2500,
      items: [],
    },
  ];
  const view = (cheatDays, state = {}) =>
    nutritionView({ ...newNutritionState(), ...state }, [], {
      posts,
      goal: { energy: 2000 },
      cheatDays,
    });
  assert.match(view([]), /over your goal[\s\S]*Cheat day still open/);
  const running = view([today]);
  assert.match(running, /kcal eaten[\s\S]*Today is your cheat day/);
  assert.doesNotMatch(running, /over your goal|goal 2,000/);
  const used = view([yesterday]);
  assert.match(used, /over your goal[\s\S]*Cheat day used on Wednesday/);
  assert.match(used, /opens in 4 days/);
  assert.doesNotMatch(used, /data-action="nutrition-cheat"/);
  assert.match(view([yesterday], { date: yesterday }), /This was your cheat/);
  assert.doesNotMatch(view([], { date: yesterday }), /Cheat day still open/);

  const reminder = /You had your cheat day on Wednesday/;
  assert.match(view([yesterday], { adding: "snack" }), reminder);
  assert.doesNotMatch(view([yesterday], { adding: "lunch" }), reminder);
  assert.doesNotMatch(view([], { adding: "snack" }), /cheat day/);
});
