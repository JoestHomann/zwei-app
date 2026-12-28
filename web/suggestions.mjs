import { localDay } from "./domain.mjs";
import { recipeById, recipes, recognizeFoods, suits } from "./recipes.mjs";

const day = 86400000;
const age = (date, today) =>
  Math.max(0, (Date.parse(today) - Date.parse(date)) / day);

// How much a person seems to like each food, from their own choices and entries only.
// A chosen ingredient counts more than anything that is derived. A meal counts
// half after three weeks, so suggestions follow what someone eats at the moment.
export function tasteProfile(
  { posts, foods, tastes, preferences },
  today = localDay(),
) {
  const profile = new Map();
  const add = (name, key, weight) => {
    const entry = profile.get(name) ?? {
      chosen: 0,
      meals: 0,
      saved: 0,
      rated: 0,
    };
    entry[key] += weight;
    profile.set(name, entry);
  };
  for (const name of preferences.likes) add(name, "chosen", 4);
  for (const post of posts) {
    const eaten = new Set(
      [post.title, ...post.items.map((item) => item.name)].flatMap(
        recognizeFoods,
      ),
    );
    for (const name of eaten)
      add(name, "meals", 0.5 ** (age(post.date, today) / 21));
  }
  for (const name of new Set(
    foods.flatMap((food) => recognizeFoods(food.name)),
  ))
    add(name, "saved", 0.5);
  for (const { id, liked } of tastes)
    for (const name of recipeById.get(id)?.foods ?? [])
      add(name, "rated", liked ? 0.8 : -0.4);
  return profile;
}
// Between -1 and 1. The tenth bowl of oats says little more than the fifth.
const affinity = (entry) =>
  entry
    ? Math.tanh((entry.chosen + entry.meals + entry.saved + entry.rated) / 3)
    : 0;

// Stable for one person and day, so the list changes daily but not while reading it.
function shuffle(text) {
  let hash = 2166136261;
  for (const char of text)
    hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}

// All recipes that suit a person, best first. Rated recipes are listed elsewhere.
export function suggestRecipes(
  { userId, posts, foods, tastes, preferences },
  today = localDay(),
) {
  const profile = tasteProfile({ posts, foods, tastes, preferences }, today);
  const rated = new Set(tastes.map((taste) => taste.id));
  const recent = new Set(
    posts
      .filter((post) => age(post.date, today) < 4)
      .map((post) => post.title.trim().toLowerCase()),
  );
  const open = recipes
    .filter((recipe) => !rated.has(recipe.id) && suits(recipe, preferences))
    .map((recipe) => ({
      recipe,
      score:
        recipe.foods.reduce(
          (sum, name) => sum + affinity(profile.get(name)),
          0,
        ) /
          Math.sqrt(recipe.foods.length) +
        // What a person has chosen themselves comes before what is derived. The share
        // counts, so one liked fruit does not carry a dish of unfamiliar ingredients.
        recipe.foods.filter((name) => preferences.likes.includes(name)).length /
          recipe.foods.length +
        0.15 * shuffle(`${userId} ${today} ${recipe.id}`) -
        (recent.has(recipe.title.toLowerCase()) ? 1 : 0),
    }));
  // Each pick makes similar ones less likely to follow, so the list stays varied.
  const picked = [];
  const used = new Map();
  while (open.length) {
    const value = ({ recipe, score }) =>
      score -
      0.12 *
        recipe.foods.reduce((sum, name) => sum + (used.get(name) ?? 0), 0) -
      0.08 * (used.get(recipe.kind) ?? 0);
    let best = 0;
    for (let i = 1; i < open.length; i++)
      if (value(open[i]) > value(open[best])) best = i;
    const [{ recipe }] = open.splice(best, 1);
    for (const name of [...recipe.foods, recipe.kind])
      used.set(name, (used.get(name) ?? 0) + 1);
    picked.push(recipe);
  }
  return picked;
}

const list = (names) =>
  names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
    : names.join("");
// What a recipe needs besides the foods a person has chosen, eats or has saved.
export const unfamiliarFoods = (recipe, profile) =>
  recipe.foods.filter((name) => {
    const { chosen = 0, meals = 0, saved = 0 } = profile.get(name) ?? {};
    return chosen + meals + saved < 0.3;
  });
// Why a recipe is suggested, or an empty text when nothing is known yet.
export function suggestionReason(recipe, profile) {
  const best = (key, least, most = 2) =>
    recipe.foods
      .filter((name) => (profile.get(name)?.[key] ?? 0) >= least)
      .sort((a, b) => profile.get(b)[key] - profile.get(a)[key])
      .slice(0, most);
  const chosen = best("chosen", 1, 3);
  if (chosen.length) return `You like ${list(chosen)}`;
  const often = best("meals", 1.5);
  if (often.length) return `You often eat ${list(often)}`;
  const eaten = best("meals", 0.3);
  if (eaten.length) return `You recently had ${list(eaten)}`;
  const saved = best("saved", 0.5);
  if (saved.length) return `Uses ${list(saved)}, like your products`;
  return best("rated", 0.8).length ? "Similar to recipes you like" : "";
}
