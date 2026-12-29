import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeWeek,
  activeWeekView,
  dayInWeek,
  sumActivities,
} from "../web/active-week.mjs";
import { activity } from "../web/views.mjs";

// A Tuesday.
const now = new Date("2026-12-29T18:00:00");
let id = 0;
const entry = (date, kind, minutes, more = {}) => ({
  id: `w${++id}`,
  ownerId: "a",
  kind,
  minutes,
  date,
  meters: null,
  kcal: null,
  kcalEstimated: true,
  ...more,
});
const person = (workouts, more = {}) => ({
  me: { id: "a", name: "Alex", personalGoalMinutes: 150 },
  pair: null,
  workouts,
  weights: [{ id: "k", kg: 70, date: "2026-12-01" }],
  ...more,
});
const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const history = [
  entry("2026-12-29", "Running", 32, { kcal: 340, meters: 5210 }),
  entry("2026-12-29", "Yoga / Mobility", 20, {
    kcal: 60,
    kcalEstimated: false,
  }),
  entry("2026-12-28", "Walking", 30, { kcal: 100, meters: 2500 }),
  // The week before: Monday, Tuesday and Saturday.
  entry("2026-12-21", "Walking", 30, { kcal: 110 }),
  entry("2026-12-22", "Walking", 25, { kcal: 90 }),
  entry("2026-12-26", "Cycling", 120, { kcal: 900 }),
  entry("2026-12-29", "Running", 500, { ownerId: "b", kcal: 9999 }),
];

test("a day adds up only the own activities and says when it is an estimate", () => {
  const week = activeWeek(person(history), {}, now);
  assert.equal(week.selected, "2026-12-29");
  assert.deepEqual(
    week.days.map((x) => x.kcal),
    [100, 400, null, null, null, null, null],
  );
  const html = activeWeekView(person(history), {}, now);
  assert.match(
    text(html),
    /Today about 400 kcal burned in 2 activities Active time 52 min Distance 5\.21 km/,
  );
  assert.match(text(html), /Running 32 min · 5\.21 km about 340 kcal/);
  assert.match(text(html), /Yoga \/ Mobility 20 min 60 kcal/);
  assert.match(html, /aria-label="Tuesday, about 400 kcal"/);
  assert.match(html, /aria-label="Wednesday, still to come" disabled/);
});
test("the running week is compared up to the same weekday, a past one as a whole", () => {
  const d = person(history);
  const current = activeWeek(d, {}, now);
  assert.equal(current.difference, 500 - 200);
  assert.equal(current.average, 250);
  const html = text(activeWeekView(d, {}, now));
  assert.match(html, /Compared with last week up to Tuesday about \+300 kcal/);
  assert.match(html, /82 of 150 min 68 min to go/);
  const past = activeWeek(d, { day: "2026-12-26" }, now);
  assert.equal(past.total.kcal, 1100);
  // Nothing is known about the time before the first activity.
  assert.equal(past.difference, null);
  assert.equal(past.earlier, false);
  assert.match(
    text(activeWeekView(d, { day: "2026-12-26" }, now)),
    /Last week .* Saturday,? 26 December/,
  );
});
test("a missing calorie value is named and never counted as zero", () => {
  const d = person(
    [
      entry("2026-12-29", "Other", 40),
      entry("2026-12-28", "Walking", 30, { kcal: 100 }),
      entry("2026-12-21", "Walking", 30, { kcal: 100 }),
    ],
    { weights: [] },
  );
  const week = activeWeek(d, {}, now);
  assert.equal(week.days[1].kcal, null);
  assert.equal(week.average, 100);
  assert.equal(week.difference, null);
  assert.equal(activeWeek(d, { metric: "minutes" }, now).difference, 40);
  const html = activeWeekView(d, {}, now);
  assert.match(html, /aria-label="Tuesday, no calorie value"/);
  assert.match(text(html), /One activity has no calorie value\. Record your/);
  assert.doesNotMatch(text(html), /\b0 kcal/);
  assert.deepEqual(sumActivities([]).kcal, null);
});
test("without any calorie value the chart starts with minutes", () => {
  const d = person([entry("2026-12-29", "Other", 40)]);
  assert.equal(activeWeek(d, {}, now).metric, "minutes");
  assert.equal(activeWeek(d, { metric: "kcal" }, now).metric, "kcal");
  assert.equal(activeWeek(person([]), {}, now).metric, "kcal");
});
test("moving by weeks opens the last active day and ends at the first week", () => {
  const d = person(history);
  assert.equal(dayInWeek(d, {}, -1, now), "2026-12-26");
  assert.equal(dayInWeek(d, { day: "2026-12-26" }, 1, now), null);
  assert.equal(
    activeWeek(d, { day: "2025-01-01" }, now).selected,
    "2026-12-29",
  );
  const gap = person([...history, entry("2026-12-08", "Walking", 10)]);
  assert.equal(dayInWeek(gap, { day: "2026-12-26" }, -1, now), "2026-12-20");
  assert.match(
    text(activeWeekView(gap, { day: "2026-12-20" }, now)),
    /14 Dec – 20 Dec .*No activity on this day/,
  );
});
test("a full list never shows a week that may be incomplete", () => {
  const many = Array.from({ length: 500 }, (_, i) =>
    entry(i < 490 ? "2026-12-28" : "2026-12-16", "Walking", 1, { kcal: 1 }),
  );
  const week = activeWeek(person(many), { day: "2026-12-22" }, now);
  assert.equal(week.earlier, false);
  assert.equal(week.difference, null);
});
test("a past week says only whether its goal was reached", () => {
  const result = {
    ownerId: "a",
    kind: "activity",
    week: "2026-12-21",
    date: "2026-12-26",
  };
  const view = (goalResults) =>
    text(
      activeWeekView(
        person(history, { goalResults }),
        { day: "2026-12-26" },
        now,
      ),
    );
  assert.match(view([result]), /Weekly goal reached/);
  assert.doesNotMatch(view([{ ...result, ownerId: "b" }]), /goal/i);
});
test("exercise is not added to a calculated calorie limit", () => {
  const plan = {
    caloriePlan: { limit: 1900 },
    nutritionGoal: { energy: 1900 },
  };
  assert.match(
    activeWeekView(person(history, plan), {}, now),
    /already includes exercise/,
  );
  assert.doesNotMatch(
    activeWeekView(
      person(history, { ...plan, nutritionGoal: { energy: 2000 } }),
      {},
      now,
    ),
    /already includes exercise/,
  );
});
test("names of activities are escaped", () => {
  const d = {
    ...person([entry("2026-12-29", "<img src=x>", 10)]),
    dates: [],
    meals: [],
  };
  assert.doesNotMatch(activity(d, { now }), /<img src=x>/);
});
