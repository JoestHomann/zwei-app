import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../server/store.mjs";
import {
  dayTotal,
  diaryLimit,
  dishes,
  firstDay,
  knownFoods,
  previousMeal,
  searchKnown,
  shiftDay,
  slotAt,
  slotOf,
  usualFoods,
} from "../web/diary.mjs";
import { ingredientGroups, portions } from "../web/ingredients.mjs";
import { newNutritionState, nutritionView } from "../web/nutrition.mjs";

const day = new Date().toISOString().slice(0, 10);
const id = (n) => String(n).padStart(32, "0");
const food = (n, extra = {}) => ({
  id: id(n),
  name: "Skyr",
  grams: 200,
  per100: 60,
  protein: 11,
  carbs: 4,
  fat: 0,
  ...extra,
});
function couple(t, path = ":memory:") {
  const store = openStore(path);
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
    const log = (items, slot = "breakfast", date = day) =>
      send("/diary", { date, slot, items, valuesShared: false });
    return { view, send, log, posts: () => view().mealPosts };
  });
  b.send("/pair/join", { code: a.send("/pair/invite").code });
  return { a, b };
}
const refused = (work, status) => assert.throws(work, { status });

test("foods of one part of the day form one private meal and are saved once", (t) => {
  const { a, b } = couple(t);
  a.log([food(1)]);
  a.log([food(1)]);
  a.log([food(2, { name: "Oats", grams: 50, per100: 380, fat: null })]);
  a.log([food(3)], "snack");
  const posts = a.posts();
  assert.equal(posts.length, 2);
  const breakfast = posts.find((post) => post.slot === "breakfast");
  assert.equal(breakfast.title, "Breakfast");
  assert.deepEqual(
    breakfast.items.map((item) => item.name),
    ["Skyr", "Oats"],
  );
  assert.equal(breakfast.energy, 310);
  // Unknown fat of one food makes the total of the meal unknown.
  assert.equal(breakfast.fat, null);
  assert.deepEqual([breakfast.shared, breakfast.valuesShared], [false, false]);
  assert.deepEqual(b.posts(), []);
});

test("food added after sharing stays private", (t) => {
  const { a, b } = couple(t);
  a.log([food(1)], "snack");
  a.send("/meal-posts/" + a.posts()[0].id, { shared: true });
  a.log([food(2, { name: "Chocolate" })], "snack");
  assert.equal(a.posts().length, 2);
  const [seen] = b.posts();
  assert.equal(b.posts().length, 1);
  assert.deepEqual(seen.items, [{ name: "Skyr" }]);
  assert.equal("slot" in seen, false);
  // A repeated request does not reach the new meal either.
  a.log([food(1)], "snack");
  assert.equal(a.posts().flatMap((post) => post.items).length, 2);
});

test("a named meal is not extended and keeps its place in the day", (t) => {
  const { a } = couple(t);
  a.send("/meal-posts", {
    title: "Pizza",
    date: day,
    slot: "dinner",
    shared: false,
    energy: 800,
  });
  a.log([food(1)], "dinner");
  assert.deepEqual(
    a
      .posts()
      .map((post) => post.title)
      .sort(),
    ["Dinner", "Pizza"],
  );
  const pizza = a.posts().find((post) => post.title === "Pizza");
  const change = { title: "Pizza", date: day, energy: 700 };
  a.send("/meal-posts/" + pizza.id, change);
  const slot = () => a.posts().find((post) => post.id === pizza.id).slot;
  assert.equal(slot(), "dinner");
  a.send("/meal-posts/" + pizza.id, { ...change, slot: "lunch" });
  assert.equal(slot(), "lunch");
});

test("amounts are corrected and the last removed food removes its meal", (t) => {
  const { a, b } = couple(t);
  a.log([food(1), food(2, { name: "Oats" })]);
  const path = (n) => `/diary/${a.posts()[0].id}/${id(n)}`;
  a.send(path(1), { grams: 100 });
  assert.equal(a.posts()[0].energy, 180);
  assert.equal(a.posts()[0].protein, 33);
  refused(() => b.send(path(1), { grams: 100 }), 404);
  refused(() => b.send(path(1), {}, "DELETE"), 404);
  refused(() => a.send(path(9), { grams: 100 }), 404);
  for (const grams of [0, -1, 10001, "5", undefined, null])
    refused(() => a.send(path(1), { grams }), 400);
  a.send(path(1), {}, "DELETE");
  assert.deepEqual(
    a.posts()[0].items.map((item) => item.name),
    ["Oats"],
  );
  a.send(path(2), {}, "DELETE");
  assert.deepEqual(a.posts(), []);
});

test("invalid diary entries are refused", (t) => {
  const { a } = couple(t);
  refused(() => a.log([]), 400);
  refused(() => a.log([food(1)], "brunch"), 400);
  refused(() => a.log([food(1)], "lunch", shiftDay(day, 3)), 400);
  refused(() => a.log([food(1, { id: "x" })]), 400);
  refused(() => a.log([food(1, { id: undefined })]), 400);
  refused(() => a.log([food(1), food(1)]), 400);
  refused(() => a.log([food(1, { per100: undefined })]), 400);
  refused(() => a.log([food(1, { grams: 0 })]), 400);
  assert.deepEqual(a.posts(), []);
});

test("a database from before the diary is extended and its meals stay editable", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-diary-"));
  const file = join(dir, "zwei.sqlite");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  {
    const store = openStore(file);
    store.close();
    const db = new DatabaseSync(file);
    db.exec(`ALTER TABLE meal_posts DROP COLUMN slot;
      ALTER TABLE nutrition_goals DROP COLUMN carbs;
      ALTER TABLE nutrition_goals DROP COLUMN fat;
      ALTER TABLE foods DROP COLUMN serving;`);
    db.close();
  }
  const { a } = couple(t, file);
  const { id: _, ...old } = food(1);
  a.send("/meal-posts", {
    title: "Bowl",
    date: day,
    shared: false,
    energy: 240,
    items: [old, { ...old, name: "Oats" }],
  });
  {
    const db = new DatabaseSync(file);
    db.prepare("UPDATE meal_posts SET items=?").run(
      JSON.stringify([old, { ...old, name: "Oats" }]),
    );
    db.close();
  }
  const [post] = a.posts();
  assert.equal(post.slot, null);
  a.send(`/diary/${post.id}/i0`, {}, "DELETE");
  // The remaining food keeps its identifier.
  assert.deepEqual(
    a.posts()[0].items.map((item) => [item.id, item.name]),
    [["i1", "Oats"]],
  );
});

const post = (n, extra = {}) => ({
  id: "p" + n,
  title: "Breakfast",
  slot: "breakfast",
  date: day,
  createdAt: day + "T08:00:00.000Z",
  energy: 120,
  protein: 22,
  carbs: 8,
  fat: 0,
  photoId: null,
  shared: false,
  valuesShared: true,
  items: [food(n)],
  ...extra,
});

test("the day adds up known nutrients of every food", () => {
  const total = dayTotal(
    [
      post(1, {
        fat: null,
        items: [food(1, { fat: 1 }), food(2, { fat: null })],
      }),
    ],
    day,
  );
  assert.equal(total.fat, 2);
  assert.equal(total.energy, 120);
});

test("parts of the day follow the clock", () => {
  const at = (hour) => slotAt(new Date(2026, 0, 1, hour));
  assert.deepEqual([8, 12, 16, 19, 23, 2].map(at), [
    "breakfast",
    "lunch",
    "snack",
    "dinner",
    "snack",
    "snack",
  ]);
  assert.equal(slotOf({ slot: "lunch", createdAt: "" }), "lunch");
  assert.equal(shiftDay("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
});

test("usual foods fit the time of day and stay in place while adding", () => {
  const yesterday = shiftDay(day, -1);
  const posts = [
    post(1, {
      slot: "dinner",
      title: "Dinner",
      date: yesterday,
      items: [food(1, { name: "Pasta", per100: 158 })],
    }),
    post(2, { date: yesterday, items: [food(2, { grams: 250 })] }),
    post(3, { date: shiftDay(day, -2), items: [food(3, { grams: 100 })] }),
  ];
  const usual = (slot, more = []) =>
    usualFoods(
      knownFoods({
        posts: [...more, ...posts],
        foods: [{ id: "f", name: "skyr", brand: "Milbona", energy: 60 }],
        slot,
        date: day,
      }),
    );
  const [first, second] = usual("breakfast");
  // Eaten and saved foods are one entry with the last amount.
  assert.deepEqual([first.key, first.grams], ["food:f", 250]);
  assert.equal(second.name, "Pasta");
  assert.equal(usual("dinner")[0].name, "Pasta");
  const adding = [post(4, { items: Array(9).fill(food(4, { name: "Tea" })) })];
  assert.equal(usual("breakfast", adding)[0].key, "food:f");
});

test("search finds beginnings of words and German names of basics", () => {
  const known = knownFoods({ posts: [], foods: [], slot: "lunch" });
  const names = (query) => searchKnown(query, known).map((x) => x.name);
  assert.deepEqual(names("bana"), ["Banana"]);
  assert.ok(names("Haferflocken").includes("Oats, dry"));
  assert.ok(names("rice cooked").includes("White rice, cooked"));
  assert.deepEqual(names("xyz"), []);
  assert.deepEqual(names("  "), []);
  const basics = new Set(
    Object.values(ingredientGroups)
      .flat()
      .map(([name]) => name),
  );
  for (const name of Object.keys(portions)) assert.ok(basics.has(name), name);
  assert.equal(known.find((x) => x.name === "Banana").grams, 120);
});

test("the previous meal and named dishes can be repeated", () => {
  const posts = [
    post(1, { title: "Pizza", slot: "dinner", items: [] }),
    post(2, { date: shiftDay(day, -2) }),
    post(3, { date: shiftDay(day, -5) }),
  ];
  const previous = previousMeal(posts, "breakfast", day);
  assert.equal(previous.date, shiftDay(day, -2));
  assert.equal(previous.energy, 120);
  assert.equal(previousMeal(posts, "lunch", day), null);
  assert.deepEqual(
    dishes(posts, [{ id: "shakshuka", liked: true }]).map((x) => x.title),
    ["Pizza", "Shakshuka with feta and chickpeas"],
  );
  assert.equal(firstDay(posts), null);
  assert.equal(firstDay(Array(diaryLimit).fill(posts[2])), shiftDay(day, -4));
});

test("the diary escapes names and says who sees a meal", () => {
  const today = new Date();
  const local = shiftDay(
    `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`,
    0,
  );
  const view = (posts, state = {}) =>
    nutritionView({ ...newNutritionState(), ...state }, [], {
      posts,
      partner: { name: "<Sam>" },
    });
  const own = post(1, { date: local, items: [food(1, { name: "<b>" })] });
  assert.match(view([own]), /&lt;b&gt;[\s\S]*Only you/);
  assert.match(
    view([{ ...own, shared: true, valuesShared: false }]),
    /Shared with &lt;Sam&gt; without values/,
  );
  assert.match(view([own], { open: `p1/${id(1)}` }), /Save amount/);
  const add = view([own], { adding: "breakfast", search: '"><i>' });
  assert.doesNotMatch(add, /<i>|<b>/);
  assert.match(add, /Search all products/);
});
