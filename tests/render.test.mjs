import { test } from "node:test";
import assert from "node:assert/strict";
import {
  auth,
  nav,
  today,
  activity,
  together,
  profile,
  workoutHistory,
} from "../web/views.mjs";
import { localDay } from "../web/domain.mjs";
const d = {
  me: { id: "a", name: "<script>bad</script>", email: "a@invalid.test" },
  pair: null,
  workouts: [],
  weights: [],
  dates: [],
  meals: [],
  checkins: [],
  encouragements: [],
  routines: [],
};
test("all four screens render empty accounts safely and do not render unescaped identity", () => {
  for (const render of [today, activity, together, profile]) {
    const html = render(d);
    assert.ok(html.includes("h1"));
    assert.doesNotMatch(html, /<script>bad<\/script>/);
  }
  assert.match(auth("signup"), /name="password"/);
  assert.doesNotMatch(today(d), /name="shared"/);
  const navigation = nav("today");
  for (const label of ["Today", "Activity", "Together", "Profile"])
    assert.ok(navigation.includes(label));
});
test("account confirmation and recovery views provide the required forms and neutral email instructions", () => {
  assert.match(auth("login"), /data-action="recover-mode"/);
  assert.match(auth("login"), /name="remember"/);
  assert.match(auth("login"), /Open as Web App/);
  assert.match(auth("verify"), /data-form="verify-email"/);
  assert.match(auth("verify"), /autocomplete="current-password"/);
  assert.match(auth("recover"), /data-form="recover"/);
  assert.match(
    auth("recover-sent"),
    /If the address belongs to a verified account/,
  );
  const reset = auth("reset");
  assert.match(reset, /data-form="reset-password"/);
  assert.match(reset, /name="passwordConfirmation"/);
  assert.match(reset, /minlength="12"/);
  assert.doesNotMatch(reset, /name="token"/);
});
test("paired view defaults workout sharing off and never renders another weight", () => {
  const paired = {
    ...d,
    pair: {
      id: "p",
      partner: { id: "b", name: "B" },
      goalMinutes: 120,
      goalDays: 2,
      connectedDays: [],
    },
    weights: [{ kg: 88, date: "2026-12-27" }],
  };
  assert.match(today(paired), /type="checkbox" name="shared">/);
  assert.doesNotMatch(together(paired), /88 kg/);
  assert.match(together(paired), /Connected days this week/);
  assert.match(activity(paired), /Weight · only for you/);
});
test("optional setup, display controls and time-zone sharing are presented without exposing private activity", () => {
  const paired = {
    ...d,
    me: {
      ...d.me,
      setupComplete: false,
      timeZone: "Europe/Berlin",
      timeZoneShared: false,
    },
    pair: {
      id: "p",
      partner: { id: "b", name: "Partner", timeZone: "Pacific/Auckland" },
    },
    workouts: [
      {
        ownerId: "a",
        kind: "Private workout",
        minutes: 11,
        date: localDay(),
        shared: false,
      },
      {
        ownerId: "b",
        kind: "Shared walk",
        minutes: 25,
        date: localDay(),
        shared: true,
      },
    ],
    dates: [
      {
        id: "date",
        title: "Workout together",
        creatorId: "b",
        minutes: 25,
        date: new Date(Date.now() + 86400000).toISOString(),
        status: "proposed",
      },
    ],
  };
  const home = today(paired);
  assert.match(home, /Make ZWEI yours/);
  assert.match(home, /Skip for now/);
  assert.match(home, /Recent shared activity/);
  assert.match(home, /Shared walk/);
  assert.doesNotMatch(home, /Private workout/);
  assert.match(together(paired), /Your device/);
  assert.match(together(paired), /<strong>Partner<\/strong>/);
  assert.doesNotMatch(
    today({ ...paired, me: { ...paired.me, setupComplete: true } }),
    /Make ZWEI yours/,
  );
  const settings = profile(paired, { largeText: true, highContrast: true });
  assert.match(settings, /name="timeZone"[^>]*value="Europe\/Berlin"/);
  assert.match(settings, /name="shared"><span>Share this time zone/);
  assert.match(settings, /name="largeText" checked/);
  assert.match(settings, /name="highContrast" checked/);
});
test("routine privacy management names only the owner's shared entries", () => {
  const paired = {
    ...d,
    pair: { id: "p", partner: { id: "b", name: "Partner" } },
    routines: [
      {
        id: "mine",
        ownerId: "a",
        kind: "food",
        date: "2026-12-01",
        checked: true,
        shared: true,
      },
      {
        id: "private",
        ownerId: "a",
        kind: "rest",
        date: "2026-12-02",
        checked: true,
        shared: false,
      },
      {
        id: "other",
        ownerId: "b",
        kind: "movement",
        date: "2026-12-03",
        checked: true,
        shared: true,
      },
    ],
  };
  const html = profile(paired);
  assert.match(html, /Make Eat mindfully on 2026-12-01 private/);
  assert.match(html, /data-action="routine-revoke-all"/);
  assert.doesNotMatch(html, /data-id="(?:other|private)"/);
});
test("weekly goal displays actual percentages and a partner's explicitly shared target", () => {
  const date = localDay();
  const paired = {
    ...d,
    me: {
      ...d.me,
      personalGoalMinutes: 20,
      personalGoalShared: true,
      weightGoalKg: 84.5,
    },
    pair: {
      id: "p",
      partner: { id: "b", name: "B", sharedGoalMinutes: null },
      goalMinutes: 10,
    },
    workouts: [
      { ownerId: "a", kind: "Running", minutes: 30, date, shared: false },
      { ownerId: "b", kind: "Running", minutes: 25, date, shared: true },
    ],
  };
  const home = today(paired);
  assert.match(home, /250 %/);
  assert.match(home, /150 %/);
  assert.match(home, /aria-valuenow="100"/);
  assert.match(home, /aria-valuetext="25 of 10 min \(250 %\)"/);
  assert.doesNotMatch(home, /Shared goal/);
  assert.match(
    today({
      ...paired,
      pair: {
        ...paired.pair,
        partner: { ...paired.pair.partner, sharedGoalMinutes: 20 },
      },
    }),
    /Shared goal 20 min · 125 %/,
  );
  assert.match(
    today({ ...paired, pair: { ...paired.pair, goalMinutes: null } }),
    /No goal/,
  );
  assert.match(profile(paired), /name="shared" checked/);
  assert.match(profile(paired), /name="kg"[^>]+value="84\.5"/);
  assert.doesNotMatch(together(paired), /84[,.]5 kg/);
});
test("Today offers High Five only when paired and displays the latest incoming signal safely", () => {
  assert.doesNotMatch(today(d), /data-action="high-five"/);
  const paired = {
    ...d,
    pair: { id: "p", partner: { id: "b", name: "B" } },
    encouragements: [
      { ownerId: "a", text: "Own greeting", date: "2026-12-27T12:00:00.000Z" },
      { ownerId: "b", text: "<High Five>", date: "2026-12-27T11:00:00.000Z" },
      {
        ownerId: "b",
        text: "Older greeting",
        date: "2026-12-27T10:00:00.000Z",
      },
    ],
  };
  const home = today(paired);
  assert.match(home, /data-action="high-five"/);
  assert.match(home, /&lt;High Five&gt;/);
  assert.doesNotMatch(home, /Own greeting|Older greeting|<High Five>/);
});
test("workout history filters and prefills only the account owner's editable entries", () => {
  const date = localDay();
  const history = {
    ...d,
    pair: { id: "p", partner: { id: "b", name: "B" } },
    workouts: [
      {
        id: "1",
        ownerId: "a",
        kind: "Running",
        minutes: 35,
        date,
        shared: true,
      },
      {
        id: "2",
        ownerId: "a",
        kind: "Legacy <workout>",
        minutes: 17,
        date: "2020-01-01",
        shared: false,
      },
      {
        id: "3",
        ownerId: "b",
        kind: "Partner workout",
        minutes: 20,
        date,
        shared: true,
      },
    ],
  };
  assert.doesNotMatch(workoutHistory(history), /Partner workout/);
  assert.doesNotMatch(
    workoutHistory(history, { filter: "shared" }),
    /Legacy &lt;workout&gt;/,
  );
  assert.doesNotMatch(
    workoutHistory(history, { filter: "private" }),
    /Running/,
  );
  assert.doesNotMatch(
    workoutHistory(history, { filter: "week" }),
    /Legacy &lt;workout&gt;/,
  );
  const edit = workoutHistory(history, { filter: "private", editingId: "2" });
  assert.match(edit, /data-form="workout-edit"/);
  assert.match(edit, /<option selected>Legacy &lt;workout&gt;<\/option>/);
  assert.match(edit, /name="minutes"[^>]+value="17"/);
  assert.match(edit, /name="date"[^>]+value="2020-01-01"/);
  assert.doesNotMatch(edit, /name="shared"/);
  assert.doesNotMatch(
    workoutHistory(history, { editingId: "3" }),
    /data-form="workout-edit"/,
  );
});
