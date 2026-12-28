import { asDay, daysUntil, localDay, weekStart } from "./domain.mjs";
import { ingredientGroups, portions } from "./ingredients.mjs";
import { recipeById, recognizeFoods } from "./recipes.mjs";

// The food diary: what belongs to a day, and which foods are offered to add.
export const slots = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snacks",
};
export const nutrients = ["protein", "carbs", "fat"];
// Own meals in the dashboard. Days before the oldest of them cannot be opened.
export const diaryLimit = 200;

export function ingredientCalories(grams, per100) {
  if (
    !Number.isFinite(grams) ||
    grams <= 0 ||
    grams > 10000 ||
    !Number.isFinite(per100) ||
    per100 < 0 ||
    per100 > 900
  )
    throw new RangeError("Enter a valid weight and energy value.");
  return (grams * per100) / 100;
}
export const mealCalories = (rows) =>
  rows.reduce(
    (total, row) => total + ingredientCalories(row.grams, row.per100),
    0,
  );
// A nutrient is only totalled when every ingredient has a value for it.
export function mealNutrition(rows) {
  const totals = { energy: mealCalories(rows) };
  for (const key of nutrients)
    totals[key] = rows.some((row) => row[key] == null)
      ? null
      : rows.reduce((sum, row) => sum + (row.grams * row[key]) / 100, 0);
  return totals;
}

// Whether the values of a meal follow from its foods.
export const hasValues = (items) =>
  items.length > 0 &&
  items.every((item) => item.per100 != null && item.grams > 0);
// Foods added one by one form a plain list. A meal with its own name, a photo or a
// total typed by hand is shown as one dish.
export const isPlain = (post) =>
  post.title === slots[post.slot] && !post.photoId && hasValues(post.items);

export function slotAt(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 4 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 17 && hour < 22) return "dinner";
  return "snack";
}
// Meals saved before the diary existed belong to the time they were saved.
export const slotOf = (post) => post.slot ?? slotAt(new Date(post.createdAt));

export function shiftDay(date, days) {
  const [y, m, d] = date.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + days));
}
export function dayName(date, today = localDay()) {
  if (date === today) return "Today";
  if (date === shiftDay(today, -1)) return "Yesterday";
  const weekday = new Date(date + "T12:00:00").toLocaleDateString("en-GB", {
    weekday: "short",
  });
  return `${weekday} ${asDay(date)}`;
}
// The one cheat day of the current week. `used` is its date, or null while it is open.
export function cheatWeek(cheatDays, now = new Date()) {
  const monday = localDay(weekStart(now));
  const next = shiftDay(monday, 7);
  const days = daysUntil(next, now);
  return {
    used: cheatDays.find((day) => day >= monday && day < next) ?? null,
    opens: days === 1 ? "tomorrow" : `in ${days} days`,
  };
}
// The oldest day that is certainly complete.
export const firstDay = (posts) =>
  posts.length < diaryLimit ? null : shiftDay(posts.at(-1).date, 1);

// Everything eaten on one day. Meals without a value are counted, not guessed.
export function dayTotal(posts, date) {
  const meals = posts.filter((post) => post.date === date);
  const sum = (key) => {
    const known = meals.flatMap((post) =>
      hasValues(post.items ?? [])
        ? post.items
            .filter((item) => item[key] != null)
            .map((item) => (item.grams * item[key]) / 100)
        : post[key] == null
          ? []
          : [post[key]],
    );
    return known.length ? known.reduce((a, b) => a + b, 0) : null;
  };
  return {
    meals: meals.length,
    unknown: meals.filter((post) => post.energy == null).length,
    energy: meals.reduce((total, post) => total + (post.energy ?? 0), 0),
    ...Object.fromEntries(nutrients.map((key) => [key, sum(key)])),
  };
}

const values = ({ name, per100, protein, carbs, fat }) => ({
  name,
  per100,
  protein: protein ?? null,
  carbs: carbs ?? null,
  fat: fat ?? null,
});
export const identity = ({ name, per100 }) => `${name.toLowerCase()}|${per100}`;
const halfLife = 14;

const basics = Object.values(ingredientGroups)
  .flat()
  .map(([name, per100, protein, carbs, fat]) => ({
    ...values({ name, per100, protein, carbs, fat }),
    key: `basic:${name}`,
    portion: portions[name] ?? null,
  }));
export const productFood = (product, key) => ({
  ...values({ ...product, per100: product.energy }),
  key,
  brand: product.brand,
  portion: product.serving ? ["1 portion", product.serving] : null,
});

// Every food a person can add without searching elsewhere: what they have eaten, their
// products and the basics. A food appears once and remembers its last amount.
// What was added to the open meal does not count yet, so the list stays still while
// someone picks one food after the other.
export function knownFoods({
  posts,
  foods,
  slot,
  date = null,
  today = localDay(),
}) {
  const known = new Map();
  // The same product saved twice is listed once.
  for (const food of [
    ...foods.map((product) => productFood(product, `food:${product.id}`)),
    ...basics,
  ])
    if (!known.has(identity(food)))
      known.set(identity(food), { ...food, uses: 0, grams: null });
  // The newest meal comes first and decides about the amount.
  for (const post of posts) {
    if (post.date === date && slotOf(post) === slot) continue;
    const age = Math.max(
      0,
      (Date.parse(today) - Date.parse(post.date)) / 864e5,
    );
    // What someone eats at this time of day matters most.
    const weight = 0.5 ** (age / halfLife) * (slotOf(post) === slot ? 4 : 1);
    for (const item of post.items) {
      if (item.per100 == null) continue;
      const id = identity(item);
      const food = known.get(id) ?? {
        ...values(item),
        key: `eaten:${id}`,
        portion: null,
        uses: 0,
        grams: null,
      };
      food.uses += weight;
      food.grams ??= item.grams;
      known.set(id, food);
    }
  }
  return [...known.values()].map((food) => ({
    ...food,
    grams: food.grams ?? food.portion?.[1] ?? 100,
  }));
}
export const usualFoods = (known) =>
  known.filter((food) => food.uses > 0).sort((a, b) => b.uses - a.uses);

// Meals with a name of their own and liked recipes, to add again as a whole.
export function dishes(posts, tastes = []) {
  const found = new Map();
  for (const post of posts) {
    const id = post.title.toLowerCase();
    if (!Object.values(slots).includes(post.title) && !found.has(id))
      found.set(id, {
        key: `dish:${post.id}`,
        title: post.title,
        energy: post.energy,
        items: post.items,
      });
  }
  for (const { id, liked } of tastes) {
    const recipe = liked && recipeById.get(id);
    if (recipe && !found.has(recipe.title.toLowerCase()))
      found.set(recipe.title.toLowerCase(), {
        key: `recipe:${id}`,
        title: recipe.title,
        energy: mealCalories(recipe.items),
        items: recipe.items,
      });
  }
  return [...found.values()];
}

const words = (value) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
// Every word has to begin a word of the name. German names of common foods also find
// the English basics.
export function searchKnown(query, known) {
  const wanted = words(query);
  if (!wanted.length) return [];
  const meant = new Set(recognizeFoods(query));
  return known
    .map((food) => {
      const text = words(`${food.name ?? food.title} ${food.brand ?? ""}`);
      const named = wanted.every((word) =>
        text.some((part) => part.startsWith(word)),
      );
      const translated =
        !named &&
        food.key.startsWith("basic:") &&
        recognizeFoods(food.name).some((name) => meant.has(name));
      return { food, rank: named ? 2 : translated ? 1 : 0 };
    })
    .filter(({ rank }) => rank)
    .sort((a, b) => b.rank - a.rank || (b.food.uses ?? 0) - (a.food.uses ?? 0))
    .map(({ food }) => food);
}

// The last time this part of the day was recorded, to repeat it with one tap.
export function previousMeal(posts, slot, date) {
  const earlier = posts.filter(
    (post) =>
      post.date < date && slotOf(post) === slot && hasValues(post.items),
  );
  if (!earlier.length) return null;
  const last = earlier.reduce((a, b) => (a.date >= b.date ? a : b)).date;
  const items = earlier
    .filter((post) => post.date === last)
    .flatMap((post) => post.items);
  return { date: last, items, energy: mealCalories(items) };
}
