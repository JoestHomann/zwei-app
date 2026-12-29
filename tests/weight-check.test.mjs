import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.mjs";
import { calorieLimit, correctionFor } from "../web/calories.mjs";
import { calorieForm, limitPreview } from "../web/calories-view.mjs";
import { shiftDay } from "../web/diary.mjs";
import { localDay } from "../web/domain.mjs";
import { newNutritionState, nutritionView } from "../web/nutrition.mjs";
import { trendOver, weightCheck } from "../web/weight-check.mjs";

const today = localDay();
const ago = (days) => shiftDay(today, -days);
const body = {
  sex: "male",
  birthYear: new Date().getFullYear() - 30,
  heightCm: 180,
  day: "sitting",
  exercise: "rarely",
  pace: 0.5,
};
// Two entries a week that change evenly by `change` kg over three weeks.
const weighed = (change, { days = 42, every = 3, kg = 80 } = {}) =>
  Array.from({ length: Math.floor(days / every) + 1 }, (_, i) => ({
    date: ago(i * every),
    kg: kg - (change * i * every) / 21,
  }));
const eaten = (energy, days = 28) =>
  Array.from({ length: days }, (_, i) => ({
    id: `m${i}`,
    title: "Food",
    date: ago(i + 1),
    energy,
    items: [],
  }));
const situation = ({
  change = 0,
  weights = weighed(change),
  posts = eaten(1900),
  plan = {},
  me = {},
  ...rest
} = {}) => ({
  posts,
  goal: { energy: plan.limit ?? 1940 },
  cheatDays: [],
  workouts: [],
  foods: [],
  partner: null,
  person: {
    me: { id: "a", weightGoalKg: 72, ...me },
    weights,
    caloriePlan: {
      ...body,
      limit: 1940,
      since: ago(60),
      keptOn: null,
      correction: 0,
      weeks: 3,
      measuredFrom: null,
      quietUntil: null,
      ...plan,
    },
  },
  ...rest,
});
const check = (changes) => weightCheck(situation(changes), today);
const ids = (result) => result.options.map((option) => option.id);

test("the trend uses all entries and needs about two a week", () => {
  assert.equal(trendOver(weighed(-1.5), 3, today), -1.5);
  // One heavy day does not look like a gain.
  const outlier = weighed(-1.5);
  outlier[0].kg += 1;
  assert.ok(trendOver(outlier, 3, today) < -0.7);
  assert.equal(trendOver(weighed(-1, { every: 7 }), 3, today), null);
  assert.equal(trendOver(weighed(-1, { days: 12 }), 3, today), null);
});
test("nothing is said while at least half of the planned pace is kept", () => {
  assert.equal(check({ change: -1.5 }), null);
  assert.equal(check({ change: -0.8 }), null);
  assert.equal(check({ change: -0.7 }).kind, "slow");
  assert.equal(check({ change: 0.4 }).kind, "slow");
  assert.equal(check({ change: 0.5 }).kind, "gain");
});
test("a kept limit without the planned loss offers food, exercise or both", () => {
  const result = check({ change: 0 });
  assert.equal(result.cause, "limit");
  assert.deepEqual(result.options, [
    { id: "less", limit: 1740, minutes: null },
    { id: "move", limit: 1940, minutes: 120, sessions: 4 },
    { id: "both", limit: 1840, minutes: 60, sessions: 2 },
    { id: "keep" },
  ]);
  // The extra exercise comes on top of what someone does, or reaches their goal.
  const workouts = [1, 8, 15].map((days) => ({ date: ago(days), minutes: 90 }));
  assert.equal(check({ workouts }).options[1].minutes, 210);
  const me = { personalGoalMinutes: 300 };
  assert.equal(check({ workouts, me }).options[1].minutes, 300);
});
test("the limit is not lowered when the diary explains the weight", () => {
  const gaps = check({ change: 1, posts: eaten(1900, 9) });
  assert.equal(gaps.cause, "gaps");
  assert.deepEqual(ids(gaps), ["log", "slower", "keep"]);
  const over = check({ posts: eaten(2300) });
  assert.equal(over.cause, "over");
  assert.deepEqual(ids(over), ["log", "slower", "keep"]);
  // Weekly cheat days count as eaten, although they are not days over the goal.
  const cheatDays = [3, 10, 17].map(ago);
  const posts = eaten(1900).map((post) =>
    cheatDays.includes(post.date) ? { ...post, energy: 4500 } : post,
  );
  assert.equal(check({ posts, cheatDays }).cause, "over");
  // Not again right after the person kept the goal.
  assert.equal(check({ posts: eaten(2300), plan: { keptOn: ago(5) } }), null);
});
test("the limit never falls below the safe amount", () => {
  const near = check({ plan: { limit: 1560 }, posts: eaten(1550) });
  assert.deepEqual(near.options[0], { id: "less", limit: 1500, minutes: null });
  const lowest = check({ plan: { limit: 1500 }, posts: eaten(1450) });
  assert.deepEqual(ids(lowest), ["move", "keep"]);
  // Nor any further once the estimate has been corrected by 500 kcal.
  const far = { ...body, sex: "female", exercise: "often", kg: 80 };
  const limit = calorieLimit(far).limit - 500;
  const corrected = check({
    plan: { ...far, limit, correction: -500 },
    posts: eaten(limit),
  });
  assert.deepEqual(ids(corrected), ["move", "keep"]);
});
test("a much faster loss suggests eating more, without a new limit if it was not used", () => {
  const fast = check({ change: -3 });
  assert.equal(fast.kind, "fast");
  assert.deepEqual(fast.options[0], { id: "more", limit: 2140, minutes: null });
  assert.deepEqual(ids(check({ change: -3, posts: eaten(1500) })), ["keep"]);
  assert.equal(check({ change: -2.2 }), null);
  // The first week of a new limit mostly loses water.
  assert.equal(check({ change: -3, plan: { since: ago(22) } }), null);
});
test("every decision starts a new comparison", () => {
  assert.equal(check({ plan: { since: ago(20) } }), null);
  assert.equal(check({ plan: { measuredFrom: ago(20) } }), null);
  assert.equal(check({ plan: { quietUntil: shiftDay(today, 1) } }), null);
  assert.equal(check({ plan: { measuredFrom: ago(21) } }).kind, "slow");
  // Four weeks are possible for people whose cycle affects their weight.
  assert.equal(check({ plan: { weeks: 4, since: ago(27) } }), null);
  assert.equal(check({ plan: { weeks: 4 } }).planned, 2);
});
test("only people who want to lose weight by a calculated limit are checked", () => {
  assert.equal(check({ plan: { pace: 0 } }), null);
  assert.equal(check({ me: { weightGoalKg: 80 } }), null);
  assert.equal(check({ goal: { energy: 1800 } }), null);
  assert.equal(check({ weights: [] }), null);
  assert.deepEqual(check({ weights: weighed(0).slice(2) }), { last: 6 });
});
test("the card explains the difference and leaves only one proposal", () => {
  const show = (changes) =>
    nutritionView(newNutritionState(), [], situation(changes));
  const over = show({ posts: eaten(2300) });
  assert.match(over, /You are losing more slowly than planned/);
  assert.match(over, /360 over your goal/);
  assert.doesNotMatch(over, /Your goal may be too strict/);
  assert.match(show({}), /Eat 200 kcal less/);
  const partner = { id: "b", name: "Sam" };
  assert.doesNotMatch(show({ partner }), /Sam would see/);
  assert.match(
    show({ partner, me: { personalGoalShared: true } }),
    /Sam would see/,
  );
  assert.match(show({ weights: weighed(0).slice(2) }), /6 days old/);
  assert.doesNotMatch(show({ change: -1.5 }), /weight-check/);
});
test("the form shows what the weight trend changed", () => {
  const saved = { ...body, correction: -200, weeks: 4 };
  const entered = { ...body, kg: 80 };
  assert.match(limitPreview(entered, 72, saved), /1,740.*200 kcal less/);
  // Other answers are a new estimate.
  const other = limitPreview({ ...entered, day: "mixed" }, 72, saved);
  assert.doesNotMatch(other, /weight trend/);
  const d = { me: {}, weights: [], caloriePlan: saved };
  assert.match(calorieForm(d, "calorie-plan", ""), /name="fourWeeks" checked/);
});

test("the server applies a choice once, within safe bounds and privately", (t) => {
  const store = openStore(":memory:");
  t.after(() => store.close());
  const [a, b] = ["a", "b"].map((name) => {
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
    return { view, send };
  });
  b.send("/pair/join", { code: a.send("/pair/invite").code });
  const date = new Date().toISOString().slice(0, 10);
  const send = (body) => a.send("/calorie-plan/check", { date, ...body });
  assert.throws(() => send({ choice: "keep" }), { status: 404 });
  a.send("/weight-goal", { kg: 72 });
  a.send("/calorie-plan", { ...body, kg: 80, weeks: 4, date: ago(30) });
  a.send("/personal-goal", { minutes: 60, shared: true, date });
  const expected = { limit: 1940, minutes: 60 };
  const adjust = { choice: "adjust", limit: 1790, minutes: 150, expected };
  for (const change of [
    { limit: 1700 },
    { limit: 1795.5 },
    { minutes: 0 },
    { choice: "x" },
  ])
    assert.throws(() => send({ ...adjust, ...change }), { status: 400 });
  // A refused change leaves nothing behind.
  assert.equal(a.view().caloriePlan.limit, 1940);
  send(adjust);
  const after = a.view();
  assert.equal(after.nutritionGoal.energy, 1790);
  assert.equal(after.caloriePlan.correction, -150);
  assert.equal(after.caloriePlan.since, date);
  assert.equal(after.caloriePlan.weeks, 4);
  assert.equal(after.me.personalGoalMinutes, 150);
  assert.equal(after.me.personalGoalShared, true);
  assert.throws(() => send(adjust), { status: 409 });
  // The correction stays while the answers stay, also from an app without the field.
  a.send("/calorie-plan", { ...body, kg: 80, date });
  assert.equal(a.view().nutritionGoal.energy, 1790);
  assert.equal(a.view().caloriePlan.weeks, 4);
  send({ choice: "log" });
  assert.equal(a.view().caloriePlan.quietUntil, shiftDay(date, 14));
  assert.equal(a.view().caloriePlan.measuredFrom, date);
  send({ choice: "keep" });
  assert.equal(a.view().caloriePlan.quietUntil, null);
  a.send("/calorie-plan", { ...body, day: "mixed", kg: 80, date });
  assert.equal(a.view().caloriePlan.correction, 0);
  assert.equal(b.view().caloriePlan, null);
  assert.doesNotMatch(JSON.stringify(b.view()), /quietUntil|correction|1790/);
});
test("a corrected plan results in exactly the chosen limit", () => {
  for (const pace of [0.25, 0.5, 0.75]) {
    const plan = { ...body, pace, kg: 83.7 };
    const correction = correctionFor(plan, 1810);
    assert.equal(calorieLimit({ ...plan, correction }).limit, 1810);
  }
});
