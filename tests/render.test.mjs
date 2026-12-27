import { test } from "node:test";
import assert from "node:assert/strict";
import {
  auth,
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
  assert.match(together(paired), /Gemeinsame Tage diese Woche/);
  assert.match(activity(paired), /Gewicht · nur für dich/);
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
        kind: "Laufen",
        minutes: 35,
        date,
        shared: true,
      },
      {
        id: "2",
        ownerId: "a",
        kind: "Alt <Training>",
        minutes: 17,
        date: "2020-01-01",
        shared: false,
      },
      {
        id: "3",
        ownerId: "b",
        kind: "Partnertraining",
        minutes: 20,
        date,
        shared: true,
      },
    ],
  };
  assert.doesNotMatch(workoutHistory(history), /Partnertraining/);
  assert.doesNotMatch(
    workoutHistory(history, { filter: "shared" }),
    /Alt &lt;Training&gt;/,
  );
  assert.doesNotMatch(workoutHistory(history, { filter: "private" }), /Laufen/);
  assert.doesNotMatch(
    workoutHistory(history, { filter: "week" }),
    /Alt &lt;Training&gt;/,
  );
  const edit = workoutHistory(history, { filter: "private", editingId: "2" });
  assert.match(edit, /data-form="workout-edit"/);
  assert.match(edit, /<option selected>Alt &lt;Training&gt;<\/option>/);
  assert.match(edit, /name="minutes"[^>]+value="17"/);
  assert.match(edit, /name="date"[^>]+value="2020-01-01"/);
  assert.doesNotMatch(edit, /name="shared"/);
  assert.doesNotMatch(
    workoutHistory(history, { editingId: "3" }),
    /data-form="workout-edit"/,
  );
});
