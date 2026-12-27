import { test } from "node:test";
import assert from "node:assert/strict";
import { auth, today, activity, together, profile } from "../web/views.mjs";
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
