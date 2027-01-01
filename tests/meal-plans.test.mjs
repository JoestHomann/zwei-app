import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.mjs";
import { planDays, shiftDay } from "../web/diary.mjs";
import { localDay } from "../web/domain.mjs";
import { dayOutlook, recentMeals, snackIdeas } from "../web/meal-planner.mjs";
import { newNutritionState, nutritionView } from "../web/nutrition.mjs";
import { defaultPreferences, recognizeFoods } from "../web/recipes.mjs";

const day = new Date().toISOString().slice(0, 10);
const id = (n) => String(n).padStart(32, "0");
const food = (name, grams, per100, extra = {}) => ({
  name,
  grams,
  per100,
  protein: 10,
  carbs: 4,
  fat: 1,
  ...extra,
});
const bowl = [food("Skyr", 200, 60), food("Oats, dry", 50, 380)];
const refused = (work, status) => assert.throws(work, { status });

function couple(t) {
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
    const send = (path, body = {}, verb = "POST") =>
      store.mutate(
        uid,
        uid,
        view().pair?.id ?? "none",
        "/api" + path,
        verb,
        body,
      );
    return { view, send, exported: () => store.exportOwn(uid) };
  });
  b.send("/pair/join", { code: a.send("/pair/invite").code });
  return { a, b };
}

test("a meal is saved once under its own name, changed and deleted", (t) => {
  const { a, b } = couple(t);
  const meal = { id: id(1), title: "Bowl", slot: "breakfast", items: bowl };
  a.send("/saved-meals", meal);
  a.send("/saved-meals", meal);
  const [saved] = a.view().savedMeals;
  assert.equal(a.view().savedMeals.length, 1);
  assert.equal(saved.energy, 310);
  assert.equal("id" in saved.items[0], false);
  refused(
    () => a.send("/saved-meals", { ...meal, id: id(2), title: " bowl" }),
    409,
  );
  a.send("/saved-meals/" + id(1), { title: "BOWL", items: [bowl[0]] });
  assert.deepEqual(
    a.view().savedMeals.map((x) => [x.title, x.energy, x.slot]),
    [["BOWL", 120, "breakfast"]],
  );
  // The partner neither sees nor changes it, and may use the same name.
  assert.deepEqual(b.view().savedMeals, []);
  b.send("/saved-meals", { ...meal, id: id(3) });
  refused(() => b.send("/saved-meals/" + id(1), meal), 404);
  refused(() => b.send("/saved-meals/" + id(1), {}, "DELETE"), 404);
  for (const wrong of [
    { title: "" },
    { slot: "brunch" },
    { items: [] },
    { items: "x" },
  ])
    refused(
      () =>
        a.send("/saved-meals", { ...meal, id: id(4), title: "New", ...wrong }),
      400,
    );
  // A dish of which only the energy is known can be saved as well.
  a.send("/saved-meals", { title: "Pizza", slot: "dinner", energy: 900 });
  assert.equal(a.exported().savedMeals.length, 2);
  a.send("/saved-meals/" + id(1), {}, "DELETE");
  assert.deepEqual(
    a.view().savedMeals.map((x) => x.title),
    ["Pizza"],
  );
});

test("a plan counts only once it is ticked off, and only once", (t) => {
  const { a, b } = couple(t);
  const plan = (n, extra) =>
    a.send("/meal-plan", {
      id: id(n),
      date: day,
      slot: "lunch",
      items: bowl,
      ...extra,
    });
  plan(1);
  plan(1);
  plan(2, { title: "Pizza", items: [], energy: 900 });
  plan(3, { date: shiftDay(day, 3) });
  assert.equal(a.view().mealPlan.length, 3);
  assert.deepEqual(a.view().mealPosts, []);
  assert.deepEqual(b.view().mealPlan, []);
  assert.doesNotMatch(JSON.stringify(b.view()), /Pizza/);

  a.send("/meal-plan/" + id(1), { items: [bowl[0]] });
  refused(() => b.send("/meal-plan/" + id(1), { items: bowl }), 404);
  refused(() => b.send("/meal-plan/" + id(1), {}, "DELETE"), 404);
  // Somebody else's plan is skipped like one that is gone.
  b.send("/meal-plan/eaten", { ids: [id(1)] });
  assert.equal(a.view().mealPlan.length, 3);

  const eat = (...ids) =>
    a.send("/meal-plan/eaten", { ids, valuesShared: false });
  eat(id(1), id(2));
  eat(id(1), id(2));
  const posts = a.view().mealPosts;
  assert.deepEqual(
    posts.map((post) => [post.title, post.energy, post.shared]).sort(),
    [
      ["Lunch", 120, false],
      ["Pizza", 900, false],
    ],
  );
  assert.ok(posts.every((post) => !post.valuesShared && post.slot === "lunch"));
  assert.match(
    posts.find((post) => post.title === "Lunch").items[0].id,
    /^[0-9a-f]{32}$/,
  );
  assert.deepEqual(b.view().mealPosts, []);
  // A later day cannot be ticked off, and its plan stays.
  refused(() => eat(id(3)), 400);
  assert.equal(a.view().mealPlan.length, 1);
  assert.equal(a.exported().mealPlan.length, 1);
  refused(() => plan(4, { date: shiftDay(day, -3) }), 400);
  refused(() => plan(4, { date: shiftDay(day, planDays + 3) }), 400);
  refused(() => plan(4, { items: [] }), 400);
  refused(() => a.send("/meal-plan/eaten", { ids: [] }), 400);
  a.send("/meal-plan/" + id(3), {}, "DELETE");
  assert.deepEqual(a.view().mealPlan, []);
});

const today = localDay();
let n = 0;
const entry = (slot, date, items, extra = {}) => ({
  id: `m${++n}`,
  title: {
    breakfast: "Breakfast",
    lunch: "Lunch",
    dinner: "Dinner",
    snack: "Snacks",
  }[slot],
  slot,
  date,
  createdAt: date + "T08:00:00.000Z",
  energy: items.reduce((sum, x) => sum + (x.grams * x.per100) / 100, 0),
  photoId: null,
  items: items.map((item, i) => ({ id: `i${i}`, ...item })),
  ...extra,
});
const ago = (days) => shiftDay(today, -days);

test("recent meals are different combinations, the newest first", () => {
  const posts = [
    entry("breakfast", today, [food("Tea", 200, 1)]),
    entry("breakfast", ago(1), [{ ...bowl[0], grams: 150 }]),
    entry("breakfast", ago(1), [bowl[1]], { title: "Oats" }),
    entry("breakfast", ago(2), bowl),
    entry("breakfast", ago(3), [food("Bread", 80, 250)], { title: "Toast" }),
    entry("breakfast", ago(4), [], { title: "Café", energy: 500 }),
    entry("lunch", ago(1), [food("Rice", 80, 250)]),
  ];
  const list = recentMeals(posts, "breakfast", today);
  assert.deepEqual(
    list.map((meal) => [meal.title, meal.date, meal.energy]),
    [
      [null, ago(1), 280],
      ["Toast", ago(3), 200],
      ["Café", ago(4), 500],
    ],
  );
  // A saved meal is listed once, under its name.
  const saved = [{ id: "s", title: "Bowl", slot: "breakfast", items: bowl }];
  assert.equal(recentMeals(posts, "breakfast", today, saved).length, 2);
});

const options = (extra = {}) => ({
  posts: [],
  plans: [],
  foods: [],
  savedMeals: [],
  tastes: [],
  preferences: defaultPreferences,
  cheatDays: [],
  goal: { energy: 1000, protein: 80, carbs: null, fat: null },
  person: { me: { id: "u" }, weights: [], caloriePlan: null },
  ...extra,
});
const planned = (slot, kcal, date = today) =>
  entry(slot, date, [food(`Meal ${slot}`, 100, kcal)]);

test("snacks fit what the plan leaves and come from own habits", () => {
  const posts = [
    entry("snack", ago(1), [food("Skyr", 200, 60, { protein: 11 })]),
    entry("snack", ago(2), [food("Chips", 200, 530, { protein: 6 })]),
  ];
  const plans = [planned("lunch", 400), planned("dinner", 400)];
  const all = options({ posts, plans });
  assert.deepEqual(
    [dayOutlook(all, today).left, dayOutlook(all, today).proteinLeft],
    [200, 60],
  );
  const ideas = snackIdeas(all, today);
  assert.equal(ideas.length, 3);
  assert.equal(ideas[0].items[0].name, "Skyr");
  assert.ok(ideas.every((idea) => idea.energy <= 200));
  const names = (more) =>
    snackIdeas(options({ posts, plans, ...more }), today).flatMap((idea) =>
      idea.items.map((item) => item.name),
    );
  // A disliked food is never suggested, even if it was eaten before.
  const disliked = { ...defaultPreferences, dislikes: recognizeFoods("Skyr") };
  assert.ok(!names({ preferences: disliked }).includes("Skyr"));
  // Nothing twice, nothing for a full plan, an early plan, no goal or a cheat day.
  const again = entry("snack", today, [food("Skyr", 100, 60)]);
  assert.ok(!names({ plans: [...plans, again] }).includes("Skyr"));
  for (const more of [
    { plans: [...plans, planned("breakfast", 180)] },
    { plans: [planned("breakfast", 200)] },
    { plans: [] },
    { goal: {} },
    { cheatDays: [today] },
    {
      plans: [
        ...plans,
        { ...planned("breakfast", 0), energy: null, items: [] },
      ],
    },
  ])
    assert.deepEqual(names(more), []);
});

test("the diary keeps a plan apart from what was eaten and escapes names", () => {
  const view = (state, extra) =>
    nutritionView({ ...newNutritionState(), ...state }, [], options(extra));
  const tomorrow = shiftDay(today, 1);
  const plans = [
    { ...planned("lunch", 300), title: "<Bowl>" },
    planned("dinner", 500, tomorrow),
  ];
  const now = view({}, { plans });
  assert.match(now, /1,000 <small>kcal left/);
  assert.match(now, /After your plan: <strong>700 kcal<\/strong>/);
  assert.match(now, /Tick off &lt;Bowl&gt; as eaten/);
  const ahead = view({ date: tomorrow }, { plans });
  assert.match(ahead, /500 <small>kcal left<[\s\S]*500 planned/);
  assert.doesNotMatch(ahead, /plan-tick|<Bowl>/);
  const savedMeals = [
    { id: "s", title: "<i>", slot: "lunch", items: bowl, energy: 310 },
  ];
  const adding = (state) =>
    view({ adding: "lunch", ...state }, { plans, savedMeals });
  assert.match(adding({}), /Add food[\s\S]*Eaten[\s\S]*Add &lt;i&gt;/);
  assert.match(adding({ planning: true }), /Plan food[\s\S]*Plan &lt;i&gt;/);
  assert.match(adding({ date: tomorrow }), /Plan food/);
  assert.doesNotMatch(adding({ date: tomorrow }), /add-mode/);
  const edit = adding({ open: "saved:s", editing: "saved:s" });
  assert.match(edit, /Save changes/);
  assert.doesNotMatch(edit, /<i>/);
});
