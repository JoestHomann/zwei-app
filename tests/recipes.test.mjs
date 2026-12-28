import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../server/store.mjs";
import {
  mealNutrition,
  newNutritionState,
  nutritionView,
  recipeSlot,
  repeatedMeal,
} from "../web/nutrition.mjs";
import {
  defaultPreferences,
  foodGroups,
  likableFoods,
  recipeById,
  recipeKinds,
  recipes,
  recognizeFoods,
  suits,
} from "../web/recipes.mjs";
import {
  suggestionReason,
  suggestRecipes,
  tasteProfile,
} from "../web/suggestions.mjs";

const today = "2026-06-15";
const meal = (title, date = today, items = []) => ({ title, date, items });
const person = (changes = {}) => ({
  userId: "alex",
  posts: [],
  foods: [],
  tastes: [],
  preferences: defaultPreferences,
  ...changes,
});
const suggest = (changes) => suggestRecipes(person(changes), today);
const share = (list, food) =>
  list.slice(0, 6).filter((recipe) => recipe.foods.includes(food)).length;

test("every recipe is complete and every ingredient is known for diets", () => {
  assert.equal(recipeById.size, recipes.length);
  for (const recipe of recipes) {
    assert.ok(Object.hasOwn(recipeKinds, recipe.kind), recipe.id);
    assert.ok(recipe.steps.length && recipe.minutes > 0, recipe.id);
    for (const item of recipe.items) {
      assert.ok(
        item.per100 >= 0 && item.grams > 0,
        `${recipe.id} ${item.name}`,
      );
      // An unrecognized ingredient could slip past a diet or an exclusion.
      assert.equal(recognizeFoods(item.name).length, 1, item.name);
    }
    const { energy, protein, carbs, fat } = mealNutrition(recipe.items);
    assert.ok(energy > 100 && energy < 900, `${recipe.id} ${energy}`);
    // Fibre and rounding explain a difference; a wrong ingredient value does not.
    const calculated = 4 * protein + 4 * carbs + 9 * fat;
    assert.ok(Math.abs(calculated / energy - 1) < 0.15, recipe.id);
    if (/soy sauce/i.test(recipe.extras ?? ""))
      assert.ok(
        recipe.contains.includes("soy") && recipe.contains.includes("gluten"),
      );
  }
});

test("foods are recognized in English and German text", () => {
  for (const [text, foods] of [
    ["Hähnchenbrust mit Reis", ["chicken", "rice"]],
    ["Bratkartoffeln", ["potatoes"]],
    ["Skyr Natur", ["yogurt"]],
    ["Erdnussbutter", ["peanut butter"]],
    ["Pineapple", ["pineapple"]],
    ["Knoblauch", ["garlic"]],
    ["Eis", []],
    ["almond milk", []],
    ["", []],
  ])
    assert.deepEqual(recognizeFoods(text), foods, text);
});

test("suggestions follow what each person eats", () => {
  const fish = suggest({
    posts: [meal("Lachs mit Kartoffeln"), meal("Salmon"), meal("Lachsbowl")],
  });
  const oats = suggest({
    posts: [meal("Haferflocken"), meal("Porridge", "2026-06-10")],
  });
  assert.ok(fish[0].foods.includes("salmon"));
  assert.ok(oats[0].foods.includes("oats"));
  assert.notDeepEqual(fish.slice(0, 6), oats.slice(0, 6));
  // Ingredients and saved products count as well as titles.
  const tofu = suggest({
    posts: [meal("Lunch", today, [{ name: "Tofu, firm" }])],
  });
  assert.ok(tofu[0].foods.includes("tofu"));
  const saved = suggest({ foods: [{ name: "Hummus Natur" }] });
  assert.ok(share(saved, "hummus") > 0);
});

test("chosen ingredients lead the list, even against eating habits", () => {
  const likes = ["salmon", "avocado", "rice"];
  const preferences = { ...defaultPreferences, likes };
  const posts = [meal("Porridge"), meal("Porridge"), meal("Porridge")];
  const list = suggest({ posts, preferences });
  assert.equal(list[0].id, "salmon-rice-bowl");
  for (const recipe of list.slice(0, 4))
    assert.ok(
      recipe.foods.some((name) => likes.includes(name)),
      recipe.id,
    );
  // Everything that decides about a recipe can be chosen, and seasoning is not offered.
  assert.deepEqual(
    [...likableFoods].sort(),
    [...new Set(recipes.flatMap((recipe) => recipe.foods))].sort(),
  );
  assert.ok(!likableFoods.has("onion") && likableFoods.has("chicken"));
  assert.ok(foodGroups.every(([, names]) => names.length));
  const profile = tasteProfile(person({ posts, preferences }), today);
  assert.equal(
    suggestionReason(recipeById.get("salmon-pasta-peas"), profile),
    "You like salmon",
  );
});

test("recent meals count more than old ones", () => {
  const profile = tasteProfile(
    person({ posts: [meal("Salmon", "2026-01-01"), meal("Tofu")] }),
    today,
  );
  assert.ok(profile.get("tofu").meals > 50 * profile.get("salmon").meals);
});

test("ratings change the list and rated recipes are not suggested again", () => {
  const tastes = [
    { id: "chickpea-curry", liked: true },
    { id: "bulgur-chickpea-salad", liked: true },
    { id: "berry-porridge", liked: false },
  ];
  const list = suggest({ tastes });
  assert.ok(share(list, "chickpeas") > 0);
  for (const { id } of tastes)
    assert.ok(!list.some((recipe) => recipe.id === id));
  assert.equal(list.length, recipes.length - 3);
});

test("diet and exclusions always apply, whatever a person has eaten", () => {
  const posts = Array.from({ length: 10 }, () => meal("Chicken with cheese"));
  const vegan = suggest({
    posts,
    preferences: { ...defaultPreferences, diet: "vegan" },
  });
  assert.ok(vegan.length >= 10);
  for (const recipe of vegan)
    for (const part of ["meat", "fish", "animal", "eggs", "dairy"])
      assert.ok(!recipe.contains.includes(part), recipe.id);
  const strict = {
    diet: "vegetarian",
    avoid: ["gluten", "nuts"],
    likes: ["chicken", "oats"],
  };
  const list = suggest({ posts, preferences: strict });
  assert.ok(list.length >= 6);
  assert.ok(list.every((recipe) => suits(recipe, strict)));
  assert.ok(!list.some((recipe) => recipe.id === "berry-porridge"));
});

test("the list is stable during a day, varied and different between people", () => {
  const ids = (changes, date = today) =>
    suggestRecipes(person(changes), date).map((recipe) => recipe.id);
  assert.deepEqual(ids(), ids());
  assert.notDeepEqual(ids().slice(0, 6), ids({}, "2026-06-16").slice(0, 6));
  assert.notDeepEqual(ids().slice(0, 6), ids({ userId: "sam" }).slice(0, 6));
  const chicken = suggest({
    posts: Array.from({ length: 20 }, () => meal("Chicken")),
  });
  assert.ok(share(chicken, "chicken") >= 2 && share(chicken, "chicken") < 6);
  // What was just cooked is not suggested right away again.
  const cooked = recipeById.get("salmon-rice-bowl");
  const after = suggest({ posts: [meal(cooked.title, today, cooked.items)] });
  assert.ok(after.indexOf(cooked) > 20);
});

test("a reason is given only when it is true", () => {
  const recipe = recipeById.get("yogurt-honey-almonds");
  const reason = (changes) =>
    suggestionReason(recipe, tasteProfile(person(changes), today));
  assert.equal(reason({}), "");
  assert.equal(reason({ posts: [meal("Skyr")] }), "You recently had yogurt");
  assert.equal(
    reason({ posts: [meal("Skyr"), meal("Joghurt")] }),
    "You often eat yogurt",
  );
  assert.equal(
    reason({ foods: [{ name: "Skyr" }] }),
    "Uses yogurt, like your products",
  );
  assert.equal(
    reason({ tastes: [{ id: "yogurt-berries-nuts", liked: true }] }),
    "Similar to recipes you like",
  );
});

test("the page lists ideas, liked and hidden recipes, and a recipe becomes a meal", () => {
  const view = (changes, options) =>
    nutritionView(
      {
        ...newNutritionState(),
        tab: "recipes",
        suggested: recipes.map((recipe) => recipe.id),
        ...changes,
      },
      [],
      options,
    );
  const count = (html) => html.match(/data-entry="idea:/g)?.length ?? 0;
  assert.equal(count(view()), 6);
  assert.match(view(), /A mix to start with/);
  assert.match(view(), /Show more/);
  const snacks = view({ recipeKind: "snack", recipesShown: 100 });
  assert.equal(
    count(snacks),
    recipes.filter((recipe) => recipe.kind === "snack").length,
  );
  const rated = view(
    {},
    {
      tastes: [
        { id: "shakshuka", liked: true },
        { id: "berry-porridge", liked: false },
        { id: "removed-in-a-later-version", liked: true },
      ],
    },
  );
  assert.match(rated, /data-entry="liked:shakshuka"/);
  assert.doesNotMatch(rated, /data-entry="idea:berry-porridge"/);
  assert.match(rated, /Suggest Porridge with berries again/);

  const recipe = recipeById.get("shakshuka");
  const meal = repeatedMeal(recipe);
  assert.equal(meal.title, "Shakshuka");
  assert.equal(meal.energy, mealNutrition(recipe.items).energy);
  assert.deepEqual(meal.items, recipe.items);
  const at = (hour) => new Date(2026, 0, 1, hour);
  assert.equal(recipeSlot({ kind: "snack" }, at(8)), "snack");
  assert.equal(recipeSlot({ kind: "main" }, at(12)), "lunch");
  assert.equal(recipeSlot({ kind: "main" }, at(19)), "dinner");
});

test("ratings and preferences are validated, private and exported", () => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-recipes-"));
  const store = openStore(join(dir, "recipes.sqlite"));
  try {
    const register = (name) => {
      const password = "Test-password-123";
      const email = `${name}@example.invalid`;
      const { token } = store.register({ name, email, password });
      store.verifyEmail({ token, password });
      return store.authenticate(store.login({ email, password }).token);
    };
    const [a, b] = [register("a"), register("b")];
    let pair = "none";
    const send = (uid, path, body) =>
      store.mutate(uid, uid, pair, "/api" + path, "POST", body);
    const { code } = send(a, "/pair/invite", {});
    send(b, "/pair/join", { code });
    pair = store.dashboard(a).pair.id;

    assert.deepEqual(store.dashboard(a).foodPreferences, defaultPreferences);
    send(a, "/recipe-tastes", { id: "shakshuka", liked: false });
    send(a, "/recipe-tastes", { id: "shakshuka", liked: true });
    send(a, "/recipe-tastes", { id: "tuna-pasta", liked: false });
    send(a, "/recipe-tastes", { id: "tuna-pasta", liked: null });
    const preferences = {
      diet: "vegetarian",
      avoid: ["nuts"],
      likes: ["feta", "rice"],
    };
    send(a, "/food-preferences", { ...preferences, avoid: ["nuts", "nuts"] });
    for (const [path, body, status] of [
      ["/recipe-tastes", { id: "unknown", liked: true }, 404],
      ["/recipe-tastes", { id: "shakshuka", liked: 1 }, 400],
      ["/recipe-tastes", { id: "shakshuka" }, 400],
      ["/food-preferences", { ...preferences, diet: "constructor" }, 400],
      ["/food-preferences", { ...preferences, avoid: ["toString"] }, 400],
      ["/food-preferences", { ...preferences, likes: ["onion"] }, 400],
      ["/food-preferences", { diet: "all" }, 400],
    ])
      assert.throws(() => send(a, path, body), { status });

    const tastes = [{ id: "shakshuka", liked: true }];
    assert.deepEqual(store.dashboard(a).recipeTastes, tastes);
    assert.deepEqual(store.dashboard(a).foodPreferences, preferences);
    const partner = store.dashboard(b);
    assert.deepEqual(partner.recipeTastes, []);
    assert.doesNotMatch(JSON.stringify(partner), /shakshuka|vegetarian|feta/);
    const exported = store.exportOwn(a);
    assert.deepEqual(exported.recipeTastes, tastes);
    assert.deepEqual(exported.foodPreferences, preferences);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
