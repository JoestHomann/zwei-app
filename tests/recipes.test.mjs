import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { openStore } from "../server/store.mjs";
import {
  mealNutrition,
  newNutritionState,
  nutritionView,
  recipeSlot,
  repeatedMeal,
} from "../web/nutrition.mjs";
import { fiberPer100 } from "../web/ingredients.mjs";
import { photoLicense, recipePhotos } from "../web/recipe-photos.mjs";
import {
  defaultPreferences,
  foodGroups,
  likableFoods,
  recipeById,
  recipeKinds,
  recipes,
  dislikableFoods,
  recognizeFoods,
  suits,
} from "../web/recipes.mjs";
import {
  suggestionReason,
  suggestRecipes,
  tasteProfile,
  unfamiliarFoods,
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

test("every recipe has a small and a large photo with its credits", () => {
  const folder = new URL("../web/recipe-photos/", import.meta.url);
  const ids = recipes.map(({ id }) => id).sort();
  assert.deepEqual(Object.keys(recipePhotos).sort(), ids);
  assert.deepEqual(
    readdirSync(folder).sort(),
    ids.flatMap((id) => [`${id}.webp`, `${id}-small.webp`]).sort(),
  );
  for (const id of ids) {
    const { title, by, source } = recipePhotos[id];
    assert.ok(title && by, id);
    assert.ok(source.startsWith("https://www.flickr.com/photos/"), id);
    for (const [name, limit] of [
      [`${id}.webp`, 100_000],
      [`${id}-small.webp`, 12_000],
    ]) {
      const file = readFileSync(new URL(name, folder));
      assert.equal(file.toString("latin1", 8, 12), "WEBP", name);
      assert.ok(file.length < limit, `${name} is too large for mobile data`);
    }
  }
  assert.match(photoLicense.url, /^https:\/\/creativecommons\.org\//);
});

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

test("every recipe is balanced", () => {
  // Least protein, fiber, vegetables and fruit in grams, and the range of calories.
  const least = {
    breakfast: [12, 5, 60, 330, 600],
    main: [20, 8, 100, 450, 800],
    snack: [4.5, 3, 0, 100, 350],
  };
  for (const recipe of recipes) {
    const [protein, fiber, produce, low, high] = least[recipe.kind];
    const values = mealNutrition(recipe.items);
    assert.ok(values.protein >= protein, `${recipe.id} ${values.protein}`);
    assert.ok(recipe.fiber >= fiber, `${recipe.id} ${recipe.fiber}`);
    assert.ok(recipe.produce >= produce, `${recipe.id} ${recipe.produce}`);
    assert.ok(values.energy >= low && values.energy <= high, recipe.id);
    assert.ok(recipe.about, recipe.id);
    for (const { name } of recipe.items)
      assert.ok(Object.hasOwn(fiberPer100, name), name);
  }
  assert.ok(recipes.length >= 100);
});

test("a disliked ingredient rules a recipe out, whatever else is liked", () => {
  const preferences = {
    ...defaultPreferences,
    likes: ["banana", "strawberries"],
    dislikes: ["oats"],
  };
  const list = suggest({
    posts: [meal("Porridge"), meal("Haferflocken")],
    preferences,
  });
  assert.ok(list.length > 90);
  for (const recipe of list)
    assert.doesNotMatch(
      JSON.stringify([recipe.title, recipe.items, recipe.steps]),
      /oats|oatmeal|porridge/i,
    );
  // Oat flour is a different ingredient and can be disliked separately.
  const pancakes = recipeById.get("banana-pancakes");
  assert.ok(list.includes(pancakes));
  assert.ok(!suits(pancakes, { ...preferences, dislikes: ["oat flour"] }));
  assert.deepEqual(recognizeFoods("Oat flour"), ["oat flour"]);

  // Every food can be disliked, also seasonings, and what is made of it goes as well.
  for (const name of dislikableFoods) {
    const rest = suggest({
      preferences: { ...defaultPreferences, dislikes: [name] },
    });
    assert.ok(rest.length < recipes.length, name);
    assert.ok(rest.length > 0, name);
  }
  const without = (name, id) =>
    !suits(recipeById.get(id), { ...defaultPreferences, dislikes: [name] });
  assert.ok(without("chickpeas", "hummus-carrots"));
  assert.ok(without("cheese", "shakshuka"));
  assert.ok(without("garlic", "shakshuka"));
  assert.ok(without("onion", "shakshuka"));
});

test("recipes name every food in their text as an ingredient", () => {
  // A dislike could otherwise miss a food that only the steps mention.
  const unclear =
    /cream|bread|toast|oil|butter|pasta|noodles|potato|paprika|orange|salad|burger|bolognese|cooked rice|like rice|sandwich|pudding/gi;
  for (const recipe of recipes) {
    const text = recipe.steps.join(" ").replace(unclear, " ");
    for (const name of recognizeFoods(text))
      assert.ok(
        recipe.parts.includes(name) ||
          (name === "beans" && recipe.parts.includes("green beans")),
        `${recipe.id}: ${name}`,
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
    ["Coconut milk", ["coconut milk"]],
    ["Butternut squash", ["butternut squash"]],
    ["Egg noodles", ["egg noodles"]],
    ["Erdnüsse", ["peanuts"]],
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
  // The more of a dish is liked, the earlier it comes.
  const fit = (recipe) =>
    recipe.foods.filter((name) => likes.includes(name)).length /
    recipe.foods.length;
  const mean = (part) =>
    part.reduce((sum, recipe) => sum + fit(recipe), 0) / part.length;
  assert.ok(mean(list.slice(0, 6)) > 2 * mean(list.slice(6)));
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
  const bowl = recipeById.get("salmon-rice-bowl");
  assert.equal(
    suggestionReason(bowl, profile),
    "You like salmon, rice and avocado",
  );
  assert.deepEqual(
    unfamiliarFoods(bowl, profile),
    bowl.foods.filter((name) => !likes.includes(name)),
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
    { id: "couscous-feta-salad", liked: true },
    { id: "overnight-oats", liked: false },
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
    ...defaultPreferences,
    diet: "vegetarian",
    avoid: ["gluten", "nuts"],
    likes: ["chicken", "oats"],
  };
  const list = suggest({ posts, preferences: strict });
  assert.ok(list.length >= 6);
  assert.ok(list.every((recipe) => suits(recipe, strict)));
  assert.ok(!list.some((recipe) => recipe.id === "overnight-oats"));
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
  const recipe = recipeById.get("yogurt-berries-nuts");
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
    reason({ tastes: [{ id: "banana-nice-cream", liked: true }] }),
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
        { id: "overnight-oats", liked: false },
        { id: "removed-in-a-later-version", liked: true },
      ],
    },
  );
  assert.match(rated, /data-entry="liked:shakshuka"/);
  assert.doesNotMatch(rated, /data-entry="idea:overnight-oats"/);
  assert.match(rated, /Suggest Apple pie overnight oats again/);

  const recipe = recipeById.get("shakshuka");
  const meal = repeatedMeal(recipe);
  assert.equal(meal.title, recipe.title);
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
    send(a, "/recipe-tastes", { id: "tuna-melt", liked: false });
    send(a, "/recipe-tastes", { id: "tuna-melt", liked: null });
    const preferences = {
      diet: "vegetarian",
      avoid: ["nuts"],
      likes: ["feta", "rice"],
      dislikes: ["oats", "garlic"],
    };
    send(a, "/food-preferences", {
      ...preferences,
      avoid: ["nuts", "nuts"],
      likes: ["feta", "oats", "rice"],
    });
    // An app from before dislikes existed does not erase them.
    const { dislikes: _, ...older } = preferences;
    send(a, "/food-preferences", older);
    for (const [path, body, status] of [
      ["/recipe-tastes", { id: "unknown", liked: true }, 404],
      ["/recipe-tastes", { id: "shakshuka", liked: 1 }, 400],
      ["/recipe-tastes", { id: "shakshuka" }, 400],
      ["/food-preferences", { ...preferences, diet: "constructor" }, 400],
      ["/food-preferences", { ...preferences, avoid: ["toString"] }, 400],
      ["/food-preferences", { ...preferences, likes: ["unknown"] }, 400],
      ["/food-preferences", { ...preferences, dislikes: ["unknown"] }, 400],
      ["/food-preferences", { ...preferences, dislikes: "oats" }, 400],
      ["/food-preferences", { diet: "all" }, 400],
    ])
      assert.throws(() => send(a, path, body), { status });

    const tastes = [{ id: "shakshuka", liked: true }];
    assert.deepEqual(store.dashboard(a).recipeTastes, tastes);
    assert.deepEqual(store.dashboard(a).foodPreferences, preferences);
    const partner = store.dashboard(b);
    assert.deepEqual(partner.recipeTastes, []);
    assert.doesNotMatch(
      JSON.stringify(partner),
      /shakshuka|vegetarian|feta|garlic/,
    );
    const exported = store.exportOwn(a);
    assert.deepEqual(exported.recipeTastes, tastes);
    assert.deepEqual(exported.foodPreferences, preferences);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a database from before dislikes is extended and keeps its choices", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-dislikes-"));
  const file = join(dir, "zwei.sqlite");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const email = "old@example.invalid";
  const password = "Test-password-123";
  let store = openStore(file);
  const { token } = store.register({ name: "Old", email, password });
  store.verifyEmail({ token, password });
  const uid = store.authenticate(store.login({ email, password }).token);
  store.close();
  const db = new DatabaseSync(file);
  db.exec("ALTER TABLE food_preferences DROP COLUMN dislikes");
  db.prepare("INSERT INTO food_preferences VALUES(?,?,?,?)").run(
    uid,
    "vegetarian",
    "[]",
    '["feta"]',
  );
  db.close();
  store = openStore(file);
  t.after(() => store.close());
  assert.deepEqual(store.dashboard(uid).foodPreferences, {
    diet: "vegetarian",
    avoid: [],
    likes: ["feta"],
    dislikes: [],
  });
});
