import {
  dayTotal,
  hasValues,
  identity,
  knownFoods,
  mealNutrition,
  shiftDay,
  slotOf,
  slots,
  usualFoods,
} from "./diary.mjs";
import { localDay } from "./domain.mjs";
import { ingredientGroups } from "./ingredients.mjs";
import { recipeById, recognizeFoods } from "./recipes.mjs";
import { suggestRecipes } from "./suggestions.mjs";

// Meals to choose as a whole, and what a day looks like once its plan is eaten.

const totals = ["energy", "protein", "carbs", "fat"];
export const isSlotName = (title) => Object.values(slots).includes(title);

// Two meals are the same when they consist of the same foods, whatever the amounts.
// Meals without values for every food can only be compared by their name.
export const mealSign = ({ title, items }) =>
  hasValues(items)
    ? [...new Set(items.map(identity))].sort().join("\n")
    : `title:${(title ?? "").toLowerCase()}`;
export const savedAs = (meal, savedMeals) =>
  savedMeals.find((saved) => mealSign(saved) === mealSign(meal));
export const mealName = ({ title, items }) =>
  title ?? items.map((item) => item.name).join(", ");

// The values a meal is saved or planned with. They follow from its foods if possible.
export const mealBody = ({ items, ...meal }) => ({
  items: items.map(({ id, key, portion, brand, uses, ...item }) => item),
  ...(hasValues(items)
    ? mealNutrition(items)
    : Object.fromEntries(totals.map((key) => [key, meal[key] ?? null]))),
});

// The latest different meals at one part of the day, newest first. Everything eaten then
// is one combination. What was added to the open day does not count, so the list stays
// still while someone chooses.
export function recentMeals(posts, slot, date, savedMeals = []) {
  const days = new Map();
  for (const post of posts)
    if (post.date !== date && slotOf(post) === slot)
      days.set(post.date, [...(days.get(post.date) ?? []), post]);
  const found = new Map();
  const add = (meal) => {
    const sign = mealSign(meal);
    if (!found.has(sign) && !savedAs(meal, savedMeals)) found.set(sign, meal);
  };
  const named = ({ title }) => (isSlotName(title) ? null : title);
  for (const day of [...days.keys()].sort().reverse()) {
    const meals = days.get(day);
    const known = meals.filter((post) => hasValues(post.items));
    if (known.length) {
      const items = known.flatMap((post) => post.items);
      add({
        key: `recent:${known[0].id}`,
        title: known.length === 1 ? named(known[0]) : null,
        date: day,
        slot,
        items,
        ...mealNutrition(items),
      });
    }
    for (const post of meals)
      if (!hasValues(post.items) && named(post) && post.energy != null)
        add({ ...post, key: `recent:${post.id}`, slot });
  }
  return [...found.values()];
}

// Saved meals for this part of the day first, then the newest.
export const savedFor = (savedMeals, slot) =>
  savedMeals
    .map((meal) => ({ ...meal, key: `saved:${meal.id}` }))
    .sort((a, b) => (b.slot === slot) - (a.slot === slot));

// What was eaten and what is still planned on one day. `left` is what the daily goal
// allows after both, or null without a goal.
export function dayOutlook({ posts, plans, goal, cheatDays }, date) {
  const eaten = dayTotal(posts, date);
  const planned = dayTotal(plans, date);
  const total = Math.round(eaten.energy + planned.energy);
  const open = goal.energy && !cheatDays.includes(date);
  const protein = (eaten.protein ?? 0) + (planned.protein ?? 0);
  return {
    eaten,
    planned,
    left: open ? goal.energy - total : null,
    proteinLeft:
      open && goal.protein ? Math.round(goal.protein - protein) : null,
  };
}

const leastSnack = 50;
const mainMeals = ["breakfast", "lunch", "dinner"];
// Up to three snacks for what the plan leaves open. They come from what the person eats
// as a snack, saved as a snack or is likely to enjoy. Nothing is suggested before the day
// is mostly planned, because the rest belongs to the missing meals, and nothing once the
// plan is full.
export function snackIdeas(options, date, today = localDay()) {
  const { posts, plans, foods, goal, savedMeals, preferences, person } =
    options;
  const { eaten, planned, left, proteinLeft } = dayOutlook(options, date);
  if (date < today || !planned.meals || left === null || left < leastSnack)
    return [];
  // A total that is not known cannot say what is left.
  if (eaten.unknown || planned.unknown) return [];
  const entries = [
    ...posts.filter((post) => post.date === date),
    ...plans.filter((plan) => plan.date === date),
  ];
  const covered = mainMeals.every((slot) =>
    entries.some((entry) => slotOf(entry) === slot),
  );
  if (!covered && left > goal.energy * 0.35) return [];

  const used = new Set(
    entries.flatMap((entry) => [mealSign(entry), ...entry.items.map(identity)]),
  );
  const disliked = ({ title, items }) =>
    [title ?? "", ...items.map((item) => item.name)]
      .flatMap(recognizeFoods)
      .some((name) => preferences.dislikes.includes(name));
  const snacks = posts.filter((post) => slotOf(post) === "snack");
  const habit = new Set(snacks.flatMap((post) => post.items).map(identity));
  const usual = usualFoods(
    knownFoods({ posts: snacks, foods, slot: "snack", today }),
  ).filter((food) => habit.has(identity(food)));
  const often = usual[0]?.uses ?? 1;
  const single = (food, liking, reason) => ({
    key: `food:${identity(food)}`,
    title: null,
    items: [food],
    liking,
    reason,
  });
  const fruit = new Set(ingredientGroups.Fruit.map(([name]) => name));
  const candidates = [
    ...usual.map((food) =>
      single(food, 0.5 + food.uses / often / 2, "You often have this"),
    ),
    ...savedFor(savedMeals, "snack")
      .filter((meal) => meal.slot === "snack" && meal.energy != null)
      .map((meal) => ({ ...meal, liking: 0.9, reason: "Saved by you" })),
    ...options.tastes
      .filter(({ liked }) => liked)
      .map(({ id }) => recipeById.get(id))
      .filter((recipe) => recipe?.kind === "snack")
      .map((recipe) => ({ recipe, liking: 0.9, reason: "A recipe you like" })),
    ...suggestRecipes({ ...options, userId: person.me.id }, today)
      .filter((recipe) => recipe.kind === "snack")
      .map((recipe, i) => ({
        recipe,
        liking: Math.max(0.1, 0.5 - i * 0.05),
        reason: "Recipe idea",
      })),
    // Without any habits, a piece of fruit fits what little is left.
    ...knownFoods({ posts: [], foods: [], slot: "snack" })
      .filter((food) => fruit.has(food.name) && food.portion)
      .map((food) => single(food, 0.05, "A small extra")),
  ].map(({ recipe, ...idea }) =>
    recipe
      ? {
          ...idea,
          key: `recipe:${recipe.id}`,
          title: recipe.title,
          items: recipe.items,
        }
      : idea,
  );
  const found = new Map();
  for (const idea of candidates) {
    const values = hasValues(idea.items) ? mealNutrition(idea.items) : idea;
    const sign = mealSign(idea);
    if (
      values.energy < 20 ||
      values.energy > left ||
      used.has(sign) ||
      found.has(sign) ||
      disliked(idea)
    )
      continue;
    const filling = Math.min(1, values.energy / Math.min(left, 300));
    const protein =
      proteinLeft > 0 ? Math.min(1, (values.protein ?? 0) / proteinLeft) : 0;
    found.set(sign, {
      ...idea,
      energy: values.energy,
      protein: values.protein ?? null,
      score: idea.liking + 0.6 * protein + 0.5 * filling,
    });
  }
  return [...found.values()].sort((a, b) => b.score - a.score).slice(0, 3);
}

// The days a recipe can be planned for with one choice.
export const nextDays = (today = localDay()) =>
  Array.from({ length: 14 }, (_, i) => shiftDay(today, i));
