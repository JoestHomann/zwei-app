import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.mjs";
import { calorieLimit, isPlan } from "../web/calories.mjs";
import { shiftDay } from "../web/diary.mjs";
import { localDay } from "../web/domain.mjs";
import { newNutritionState, nutritionView } from "../web/nutrition.mjs";
import {
  fillingRecipe,
  judgedDays,
  slowerPace,
  weekReview,
  weightChange,
} from "../web/week.mjs";
import { defaultPreferences } from "../web/recipes.mjs";

const year = new Date().getFullYear();
const plan = {
  sex: "male",
  birthYear: year - 30,
  heightCm: 180,
  day: "sitting",
  exercise: "rarely",
  pace: 0.5,
  kg: 80,
};
const limit = (changes, goalKg) =>
  calorieLimit({ ...plan, ...changes }, { goalKg });

test("the limit follows from the resting needs, the day and the pace", () => {
  // Resting needs: 800 + 1125 - 150 + 5 = 1780 kcal, times 1.4.
  assert.deepEqual(limit(), { need: 2490, limit: 1940, pace: 0.5, held: null });
  assert.equal(limit({ pace: 0 }).limit, 2490);
  assert.equal(limit({ exercise: "often" }).need, 3030);
  // 166 kcal lower at rest.
  assert.equal(limit({ sex: "female" }).need, 2260);
});
test("the limit never falls below a safe amount", () => {
  const small = { sex: "female", kg: 55, heightCm: 160, birthYear: year - 60 };
  const held = limit({ ...small, pace: 0.75 });
  assert.equal(held.limit, 1200);
  assert.equal(held.held, "lowest");
  assert.ok(held.pace > 0 && held.pace < 0.75);
  // Nobody is told to eat more than they use.
  const less = limit({ ...small, sex: "unspecified", birthYear: year - 95 });
  assert.equal(less.limit, less.need);
  assert.equal(less.pace, 0);
});
test("no weight loss below a healthy weight or once the goal is reached", () => {
  const kept = (result, held) => {
    assert.equal(result.held, held);
    assert.equal(result.limit, result.need);
  };
  kept(limit({ kg: 58 }), "underweight");
  kept(limit({}, 55), "underweight");
  kept(limit({ kg: 75 }, 75), "reached");
  assert.equal(limit({}, 72).held, null);
});
test("only complete plans of adults are calculated", () => {
  assert.ok(isPlan(plan));
  for (const change of [
    { sex: "x" },
    { sex: "toString" },
    { birthYear: year - 17 },
    { heightCm: 90 },
    { heightCm: NaN },
    { day: "" },
    { exercise: undefined },
    { pace: 1 },
    { pace: null },
    { pace: "0.5" },
    { kg: 0 },
  ])
    assert.ok(!isPlan({ ...plan, ...change }), JSON.stringify(change));
});

test("the server calculates the goal and keeps everything private", (t) => {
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
    return { view, send, exported: () => store.exportOwn(uid) };
  });
  b.send("/pair/join", { code: a.send("/pair/invite").code });
  const date = new Date().toISOString().slice(0, 10);
  const before = shiftDay(date, -1);
  a.send("/nutrition-goal", { energy: 3000, protein: 120 });
  // A limit sent by the client is ignored.
  a.send("/calorie-plan", { ...plan, limit: 1, date: before });
  a.send("/calorie-plan", { ...plan, date });
  const { nutritionGoal, caloriePlan, weights } = a.view();
  assert.equal(nutritionGoal.energy, 1940);
  assert.equal(nutritionGoal.protein, 120);
  assert.equal(caloriePlan.limit, 1940);
  // The same limit keeps its start, and the same weight is recorded once.
  assert.equal(caloriePlan.since, before);
  assert.deepEqual(
    weights.map((w) => [w.kg, w.date]),
    [[80, before]],
  );
  a.send("/calorie-plan/keep", { date });
  assert.equal(a.view().caloriePlan.keptOn, date);
  a.send("/calorie-plan", { ...plan, pace: 0.25, date });
  assert.equal(a.view().caloriePlan.since, date);
  assert.equal(a.view().caloriePlan.keptOn, null);
  assert.equal(a.exported().caloriePlan.heightCm, 180);
  assert.equal(b.view().caloriePlan, null);
  assert.doesNotMatch(JSON.stringify(b.view()), /heightCm|birthYear|2220/);
  for (const change of [{ heightCm: 20 }, { kg: "80" }, { date: "2999-01-01" }])
    assert.throws(() => a.send("/calorie-plan", { ...plan, date, ...change }), {
      status: 400,
    });
  assert.equal(a.view().weights.length, 1);
});

const today = "2026-06-15";
const eaten = (ago, energy, extra = {}, from = today) => ({
  id: `m${ago}`,
  title: "Lunch",
  slot: "lunch",
  date: shiftDay(from, -ago),
  energy,
  items: [],
  ...extra,
});
const { kg, ...body } = plan;
const options = (posts, changes = {}) => ({
  posts,
  goal: { energy: 1940 },
  cheatDays: [],
  foods: [],
  tastes: [],
  preferences: defaultPreferences,
  partner: null,
  workouts: [],
  person: {
    me: { id: "a", weightGoalKg: 72 },
    weights: [{ kg, date: shiftDay(today, -1) }],
    caloriePlan: {
      ...body,
      limit: 1940,
      since: shiftDay(today, -60),
      keptOn: null,
    },
  },
  ...changes,
});

test("only fully logged days are judged, and cheat days are not missed ones", () => {
  const posts = [
    eaten(0, 5000),
    eaten(1, 2340),
    eaten(2, 1800),
    eaten(3, 1900),
    eaten(4, null),
    eaten(5, 300),
    eaten(6, 4000),
    eaten(8, 1500),
  ];
  const all = options(posts, { cheatDays: [shiftDay(today, -6)] });
  assert.deepEqual(
    judgedDays(all, 7, null, today).map((day) => day.state),
    ["open", "cheat", "open", "open", "within", "within", "over"],
  );
  const review = weekReview(all, today);
  assert.equal(review.yesterday, 400);
  assert.equal(review.within, 2);
  assert.equal(review.days, 6);
  assert.equal(review.open, 3);
  assert.equal(review.average, 2013);
  // With the cheat day the average is 2510 kcal, more than this person uses.
  assert.equal(review.belowNeed, null);
  assert.equal(
    weekReview({ ...all, posts: posts.slice(0, 4), cheatDays: [] }, today)
      .belowNeed,
    2490,
  );
});
test("two days are no average, and days before a new limit do not count", () => {
  const posts = [eaten(1, 1800), eaten(2, 1800), eaten(3, 3000)];
  const recent = options(posts);
  recent.person.caloriePlan.since = shiftDay(today, -2);
  const review = weekReview(recent, today);
  assert.equal(review.days, 2);
  assert.equal(review.average, null);
});
test("a slower pace is proposed after two weeks that were mostly over", () => {
  const days = (over, count = 14) =>
    Array.from({ length: count }, (_, i) =>
      eaten(i + 1, i < over ? 2300 : 1800),
    );
  assert.deepEqual(slowerPace(options(days(8)), today), {
    pace: 0.25,
    limit: 2220,
  });
  assert.equal(slowerPace(options(days(7)), today), null);
  assert.equal(slowerPace(options(days(9, 9)), today), null);
  // Not again right after the person decided, and not for a goal set by hand.
  const kept = options(days(14));
  kept.person.caloriePlan.keptOn = shiftDay(today, -5);
  assert.equal(slowerPace(kept, today), null);
  const manual = options(days(14), { goal: { energy: 1500 } });
  assert.equal(slowerPace(manual, today), null);
});
test("the weight trend needs enough recent entries", () => {
  const weights = [20, 10, 0].map((ago, i) => ({
    date: shiftDay(today, -ago),
    kg: 82 - i,
  }));
  const change = weightChange(weights, today);
  assert.equal(change.days, 20);
  assert.ok(change.kg < 0 && change.kg > -2);
  assert.equal(weightChange(weights.slice(1), today), null);
  assert.equal(weightChange(weights, shiftDay(today, 15)), null);
});
test("the diary answers a day over the goal kindly and without a new goal", () => {
  const now = localDay();
  const show = (posts, changes) => {
    const all = options(posts, changes);
    all.person.caloriePlan.since = shiftDay(now, -60);
    return nutritionView(newNutritionState(), [], all);
  };
  const week = [1, 2, 3, 4].map((ago) => eaten(ago, 1700, {}, now));
  assert.match(show(week), /4 of 4 days/);
  assert.match(show(week), /on track with your goal/);
  assert.doesNotMatch(show(week), /Show recipe/);
  const yesterday = show([eaten(1, 2340, {}, now), ...week.slice(1)]);
  assert.match(yesterday, /Yesterday was 400 kcal over/);
  assert.match(yesterday, /usual goal of 1,940 kcal/);
  assert.match(yesterday, /on track with your goal/);
  assert.match(yesterday, /data-action="nutrition-recipe"/);
  const over = week.map((post) => ({ ...post, energy: 2200 }));
  assert.match(
    show(over),
    /260 over your goal but less than the 2,490 you use/,
  );
  assert.doesNotMatch(show(over), /on track/);
  const cheat = show([eaten(0, 4000, {}, now)], { cheatDays: [now] });
  assert.doesNotMatch(cheat, /Your last days/);
  assert.equal(fillingRecipe(options([])).kind, "main");
});
