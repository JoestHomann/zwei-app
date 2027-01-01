import {
  addView,
  amount,
  button,
  diaryTab,
  inAddPage,
  link,
} from "./diary-view.mjs";
import {
  dayName,
  dayTotal,
  hasValues,
  ingredientCalories,
  mealCalories,
  mealNutrition,
  slotOf,
  slots,
} from "./diary.mjs";
import { escape as e, formatNumber as kcal } from "./domain.mjs";
import { nextDays } from "./meal-planner.mjs";
import { newSubmissionId } from "./drafts.mjs";
import { macroFigures } from "./feed.mjs";
import { entryRow, row, section } from "./layout.mjs";
import {
  defaultPreferences,
  diets,
  exclusions,
  dislikeGroups,
  foodGroups,
  recipeById,
  recipeKinds,
  suits,
} from "./recipes.mjs";
import { photosOf } from "./photos.mjs";
import { photoLicense, recipePhotos } from "./recipe-photos.mjs";
import {
  suggestionReason,
  tasteProfile,
  unfamiliarFoods,
} from "./suggestions.mjs";
export { dayTotal, ingredientCalories, mealCalories, mealNutrition };
export { kcal };
export const retailers = {
  aldi: "ALDI",
  lidl: "Lidl",
  rewe: "REWE",
  edeka: "EDEKA",
  kaufland: "Kaufland",
  penny: "PENNY",
  netto: "Netto",
  dm: "dm",
  rossmann: "Rossmann",
};
const nutrients = ["protein", "carbs", "fat"];
const tabs = {
  diary: "Diary",
  recipes: "Recipes",
  products: "My products",
  find: "Find",
};
const recipePage = 6;
const suggestions = ["Skyr", "Joghurt", "Vollkornbrot", "Haferflocken"];
// A whole meal that is being entered or corrected. Its identifier stays the same for
// every attempt.
export const newMealPost = () => ({
  id: newSubmissionId(),
  title: "",
  // New photos as data URLs, and the IDs of saved ones.
  photos: [],
  values: {},
  date: null,
  slot: null,
  // Whether the partner also sees calories and nutrients. Null keeps the last choice.
  valuesShared: null,
  items: [],
  // The saved meal that is being corrected.
  editing: null,
});
// Fills the form with a saved meal to correct it.
export const mealFrom = (post) => ({
  ...newMealPost(),
  title: post.title,
  valuesShared: post.valuesShared,
  items: post.items,
  values: Object.fromEntries(
    ["energy", ...nutrients].map((key) => [key, post[key]]),
  ),
  date: post.date,
  slot: slotOf(post),
  editing: post.id,
  photos: photosOf(post).map(({ id }) => id),
});
// A dish as it is saved again. Foods get new identifiers, because they are new entries.
export function repeatedMeal({ title, items, ...post }) {
  const complete = hasValues(items);
  return {
    title,
    items: items.map(({ id, ...item }) => item),
    ...(complete
      ? mealNutrition(items)
      : Object.fromEntries(
          ["energy", ...nutrients].map((key) => [key, post[key] ?? null]),
        )),
  };
}
// Breakfasts and snacks keep their place. Everything else follows the time of day.
export const recipeSlot = (recipe, now = new Date()) =>
  recipe.kind === "breakfast" || recipe.kind === "snack"
    ? recipe.kind
    : now.getHours() < 15
      ? "lunch"
      : "dinner";
export const newNutritionState = () => ({
  tab: "diary",
  // The open day. Null means today, also when the app stays open overnight.
  date: null,
  // The part of the day that food is being added to. Null shows the day.
  adding: null,
  // The food whose amount is open, in the diary or in the list to add from.
  open: null,
  // A scanned or chosen product, shown first.
  picked: null,
  // Whether food added today is planned instead of eaten.
  planning: false,
  // The meal that is getting a name, and the saved meal that is being changed.
  naming: null,
  editing: null,
  // Whether more than the last three meals are shown.
  moreMeals: false,
  list: "usual",
  search: "",
  // Products found elsewhere, and the text they were found for.
  found: [],
  foundFor: "",
  foundStatus: "",
  // Identifiers of foods that are being saved, kept until the server has them.
  pending: {},
  post: newMealPost(),
  // Ingredients suggested from a photo, waiting for review.
  estimate: null,
  // Prefilled details of a product that needs to be completed by hand.
  entry: null,
  query: "",
  store: "",
  products: [],
  status: "",
  // Suggested recipes in the order of the last visit, so that rating one does not
  // move the others. Null until the page is opened.
  suggested: null,
  recipeKind: "all",
  recipesShown: recipePage,
});
const option = (value, label, active) =>
  `<option value="${e(value)}"${value === active ? " selected" : ""}>${e(label)}</option>`;
const facts = (p) =>
  [
    ["Protein", p.protein],
    ["Carbs", p.carbs],
    ["Sugar", p.sugar],
    ["Fat", p.fat],
    ["Saturated fat", p.saturated],
    ["Salt", p.salt],
  ]
    .filter(([, value]) => value != null)
    .map(([label, value]) => `${label} ${kcal(value)} g`)
    .join(" · ");
const product = (p, actions) => {
  const brand =
    [
      p.brand && e(p.brand),
      p.grade && `Nutri-Score ${e(p.grade.toUpperCase())}`,
    ]
      .filter(Boolean)
      .join(" · ") || "Brand not listed";
  return entryRow({
    title: e(p.name),
    meta: brand,
    value: `<span class="metric">${p.energy == null ? "–" : kcal(p.energy)} <small>kcal</small></span>`,
    attributes: p.id ? `data-entry="${e(p.id)}"` : "",
    body: `${facts(p) ? `<p class="small product-facts">${facts(p)}</p>` : ""}<div class="actions">${actions}</div>`,
  });
};

const scanButton = (cls = "primary full") =>
  button("Scan a product", "nutrition-scan", cls);
// Reads the reviewed ingredients. Throws when a value is out of range.
export function reviewedIngredients(values, items) {
  return items
    .map((item, i) => [item, i])
    .filter(([, i]) => values[`use-${i}`])
    .map(([item, i]) => {
      const row = {
        protein: item.protein ?? null,
        carbs: item.carbs ?? null,
        fat: item.fat ?? null,
        name: values[`name-${i}`].trim(),
        grams: Number(values[`grams-${i}`]),
        per100:
          values[`energy-${i}`] === "" ? NaN : Number(values[`energy-${i}`]),
      };
      if (!row.name) throw new RangeError("Enter a name for each ingredient.");
      ingredientCalories(row.grams, row.per100);
      return row;
    });
}

function productsTab(state, foods) {
  const entry = state.entry ?? {};
  return `<section class="scan-intro"><p class="subtext">Scan the barcode once. The product is saved for you and ready for your diary.</p>${scanButton()}</section>
  <div class="card rows"><details class="setting"${state.entry ? " open" : ""}><summary><span>Enter a product manually</span></summary><div class="setting-body">${entry.message ? `<p class="note" role="status">${e(entry.message)}</p>` : ""}<form class="form" data-form="nutrition-food"><label>Product name<input name="name" maxlength="100" required value="${e(entry.name ?? "")}" placeholder="e.g. Plain yogurt"></label><label>Brand (optional)<input name="brand" maxlength="120" value="${e(entry.brand ?? "")}"></label><label>Barcode (optional)<input name="code" inputmode="numeric" pattern="[0-9]{8,14}" maxlength="14" title="8 to 14 digits" value="${e(entry.code ?? "")}"></label><p class="field-hint">Values per 100 g or 100 ml, as printed on the package.</p>${amount("Energy (kcal)", "energy", entry.energy, 900, true)}<div class="split">${amount("Protein (g)", "protein", entry.protein)}${amount("Carbs (g)", "carbs", entry.carbs)}${amount("Sugar (g)", "sugar", entry.sugar)}${amount("Fat (g)", "fat", entry.fat)}${amount("Saturated fat (g)", "saturated", entry.saturated)}${amount("Salt (g)", "salt", entry.salt)}</div>${amount("One portion in grams (optional)", "serving", entry.serving, 5000)}<button class="solid full" type="submit">Save product</button></form></div></details></div>
  ${section(
    "Saved products",
    foods.length
      ? `<p class="subtext">Per 100 g. Only visible to you.</p><div class="entries">${foods.map((food) => product(food, button("Add to diary", "nutrition-use", "secondary", food.id) + `<button type="button" class="danger" data-action="nutrition-forget" data-id="${e(food.id)}" aria-label="Remove ${e(food.name)}">Remove</button>`)).join("")}</div>`
      : '<p class="empty">Products you scan or save appear here.</p>',
  )}`;
}

const without = ({ diet, avoid }) =>
  [
    diets[diet].label,
    ...(avoid.length
      ? [`no ${avoid.map((part) => exclusions[part].toLowerCase()).join(", ")}`]
      : []),
  ].join(" · ");
const choice = (name, label, checked) =>
  `<label class="check"><input type="checkbox" name="${e(name)}"${checked ? " checked" : ""}><span>${e(label)}</span></label>`;
const choices = (legend, items) =>
  `<fieldset class="choices"><legend>${e(legend)}</legend>${items.join("")}</fieldset>`;
const foodsRow = (title, type, hint, groups, chosen) =>
  row(
    title,
    chosen.length ? `${chosen.length} chosen` : "Choose",
    `<form class="form" data-form="food-${type}s"><p class="field-hint">${hint}</p>${groups
      .map(([group, names]) =>
        choices(
          group,
          names.map((name) =>
            choice(
              `${type}-${name}`,
              name[0].toUpperCase() + name.slice(1),
              chosen.includes(name),
            ),
          ),
        ),
      )
      .join(
        "",
      )}<button class="solid full" type="submit">Save ingredients</button></form>`,
  );
const preferencesRow = (preferences) =>
  `<div class="card rows">${foodsRow(
    "Ingredients you like",
    "like",
    "Recipes with more of these come first.",
    foodGroups,
    preferences.likes,
  )}${foodsRow(
    "Ingredients you don’t like",
    "dislike",
    "A recipe with any of these is never suggested, even if you like the rest of it.",
    dislikeGroups,
    preferences.dislikes,
  )}${row(
    "What you eat",
    e(without(preferences)),
    `<form class="form" data-form="food-preferences"><label>Diet<select name="diet">${Object.entries(
      diets,
    )
      .map(([value, { label }]) => option(value, label, preferences.diet))
      .join("")}</select></label>${choices(
      "Leave out recipes with",
      Object.entries(exclusions).map(([value, label]) =>
        choice(`avoid-${value}`, label, preferences.avoid.includes(value)),
      ),
    )}<button class="solid full" type="submit">Save</button><p class="note">Only you can see this. If you have an allergy, always check the labels of the products you use.</p></form>`,
  )}</div>`;
const rounded = (values) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, Math.round(value)]),
  );
// The small photo has no description, because the title follows right after it.
const recipeThumb = ({ id }) =>
  Object.hasOwn(recipePhotos, id)
    ? `<img class="recipe-thumb" src="/recipe-photos/${e(id)}-small.webp" alt="" width="64" height="64" loading="lazy" decoding="async">`
    : "";
const recipePhoto = ({ id, title }) => {
  if (!Object.hasOwn(recipePhotos, id)) return "";
  const photo = recipePhotos[id];
  return `<figure class="recipe-photo"><img src="/recipe-photos/${e(id)}.webp" alt="${e(title)}, a similar dish" width="800" height="600" loading="lazy" decoding="async"><figcaption>Similar dish. Photo: ${link(photo.source, e(photo.title))} by ${e(photo.by)}, ${link(photoLicense.url, photoLicense.name)}, cropped</figcaption></figure>`;
};
// Plans a recipe for a day without leaving the list.
function planForm(recipe, date) {
  const slot = recipe.kind === "main" ? "dinner" : recipe.kind;
  const days = nextDays();
  return `<form class="form plan-recipe" data-form="nutrition-plan-recipe"><input type="hidden" name="id" value="${e(recipe.id)}"><div class="split"><label>Day<select name="date">${[...new Set([...days, ...(date > days[0] ? [date] : [])])].map((day) => option(day, dayName(day), date ?? days[0])).join("")}</select></label><label>Meal<select name="slot">${Object.entries(
    slots,
  )
    .map(([id, label]) => option(id, label, slot))
    .join(
      "",
    )}</select></label></div><button class="secondary full" type="submit">Plan this recipe</button></form>`;
}
function recipeRow(
  recipe,
  { reason = "", missing = [], liked, list = "idea", date = null },
) {
  const nutrition = mealNutrition(recipe.items);
  return entryRow({
    lead: recipeThumb(recipe),
    title: e(recipe.title),
    meta: [`${recipe.minutes} min`, e(reason)].filter(Boolean).join(" · "),
    value: `<span class="metric">${kcal(Math.round(nutrition.energy))} <small>kcal</small></span>`,
    attributes: `data-entry="${list}:${e(recipe.id)}"`,
    body: `${recipePhoto(recipe)}<p>${e(recipe.about)}</p>${macroFigures(rounded(nutrition))}<p class="small">${Math.round(recipe.fiber)} g fiber · ${kcal(recipe.produce)} g vegetables and fruit</p>${missing.length ? `<p class="small">Not in your meals or choices yet: ${e(missing.join(", "))}</p>` : ""}<ul class="recipe-items">${recipe.items.map((item) => `<li><span>${e(item.name)}</span><span>${kcal(item.grams)} g</span></li>`).join("")}</ul>${recipe.extras ? `<p class="small">Also: ${e(recipe.extras)}</p>` : ""}<ol class="recipe-steps">${recipe.steps.map((step) => `<li>${e(step)}</li>`).join("")}</ol>${button("I ate this", "nutrition-cooked", "primary full", recipe.id)}${planForm(recipe, date)}<div class="actions"><button type="button" class="${liked ? "selected" : "secondary"}" data-action="nutrition-like" data-id="${e(recipe.id)}" aria-pressed="${Boolean(liked)}">${liked ? "✓ I like this" : "I like this"}</button>${button("Not for me", "nutrition-hide", "secondary", recipe.id)}</div>`,
  });
}
function recipesTab(state, foods, { posts, tastes, preferences }) {
  const profile = tasteProfile({ posts, foods, tastes, preferences });
  const liked = new Set(tastes.filter((x) => x.liked).map((x) => x.id));
  const hidden = tastes
    .filter((x) => !x.liked && recipeById.has(x.id))
    .map((x) => recipeById.get(x.id));
  const suggested = (state.suggested ?? [])
    .map((id) => recipeById.get(id))
    .filter(
      (recipe) =>
        !hidden.includes(recipe) &&
        suits(recipe, preferences) &&
        ["all", recipe.kind].includes(state.recipeKind),
    );
  const shown = suggested.slice(0, state.recipesShown);
  const rest = suggested.length - shown.length;
  const favourites = [...liked]
    .filter((id) => recipeById.has(id))
    .map((id) => recipeById.get(id));
  const entries = (list, options) =>
    `<div class="entries">${list.map((recipe) => recipeRow(recipe, { liked: liked.has(recipe.id), date: state.date, ...options(recipe) })).join("")}</div>`;
  const personal = profile.size > 0;
  return `${preferencesRow(preferences)}
  ${section(
    "For you",
    `<p class="subtext">${personal ? "Chosen from what you eat and like. New ideas every day, each for one person." : "A mix to start with. Choose ingredients you like or save meals, and the ideas will follow your taste."}</p><div class="chips" role="group" aria-label="Kind of recipe">${Object.entries(
      { all: "All", ...recipeKinds },
    )
      .map(
        ([id, label]) =>
          `<button type="button" class="${id === state.recipeKind ? "selected" : "secondary"}" data-action="nutrition-kind" data-id="${id}" aria-pressed="${id === state.recipeKind}">${label}</button>`,
      )
      .join(
        "",
      )}</div>${shown.length ? entries(shown, (recipe) => ({ reason: suggestionReason(recipe, profile), missing: personal ? unfamiliarFoods(recipe, profile) : [] })) : '<p class="empty">No more ideas for this choice.</p>'}${rest ? button("Show more", "nutrition-more", "secondary full") : ""}`,
  )}
  ${
    favourites.length
      ? section(
          "Recipes you like",
          entries(favourites, () => ({ list: "liked" })),
        )
      : ""
  }
  ${hidden.length ? `<div class="card rows">${row("Not for me", `${hidden.length}`, `<ul class="list">${hidden.map((recipe) => `<li class="row"><span>${e(recipe.title)}</span><button type="button" class="secondary" data-action="nutrition-unhide" data-id="${e(recipe.id)}" aria-label="Suggest ${e(recipe.title)} again">Undo</button></li>`).join("")}</ul>`)}</div>` : ""}
  <p class="note">Values are calculated from the listed ingredients without seasoning. Your meals, ratings and diet stay private and are never sent to another service.</p>`;
}

function findTab(state) {
  return `${section(
    "Find a product",
    `<form class="form" data-form="nutrition-search"><label>Product or brand<input name="query" type="search" enterkeyhint="search" autocomplete="off" minlength="2" maxlength="80" required value="${e(state.query)}" placeholder="e.g. Skyr"></label><label>Store<select name="store">${option("", "All stores in Germany", state.store)}${Object.entries(
      retailers,
    )
      .map(([value, label]) => option(value, label, state.store))
      .join(
        "",
      )}</select></label><button class="primary full" type="submit">Find products</button></form><div class="chips" role="group" aria-label="Suggestions">${suggestions.map((text) => button(e(text), "nutrition-suggest", "secondary", text)).join("")}</div><p class="search-status" role="status">${e(state.status)}</p>${state.products.length ? `<p class="small">Per 100 g</p><div class="entries">${state.products.map((p, i) => product(p, button("Add to diary", "nutrition-product", "secondary", i) + link(`https://world.openfoodfacts.org/product/${p.code}`, "Details"))).join("")}</div>` : ""}<p class="note">Products sold in Germany from ${link("https://de.openfoodfacts.org/", "Open Food Facts")}, a community database (ODbL). Store information is incomplete and labels can change. Nutri-Score is a comparison aid, not dietary advice.</p>`,
  )}`;
}

export function nutritionView(
  state,
  foods = [],
  {
    chatgpt = null,
    partner = null,
    posts = [],
    plans = [],
    savedMeals = [],
    goal = {},
    cheatDays = [],
    workouts = [],
    tastes = [],
    preferences = defaultPreferences,
    // The account and its private body data, to calculate a calorie limit.
    person = { me: {}, weights: [], caloriePlan: null },
  } = {},
) {
  const options = {
    chatgpt,
    partner,
    posts,
    plans,
    savedMeals,
    goal,
    cheatDays,
    workouts,
    tastes,
    preferences,
    person,
    foods,
  };
  // Adding food takes the whole page, so the way back is a single button.
  if (inAddPage(state)) return addView(state, options);
  const content = {
    diary: (state, foods, options) => diaryTab(state, options),
    recipes: recipesTab,
    products: productsTab,
    find: findTab,
  };
  return `<div class="heading"><h1>Nutrition</h1></div>
  <div class="tabs" role="group" aria-label="Nutrition pages">${Object.entries(
    tabs,
  )
    .map(
      ([id, label]) =>
        `<button type="button" data-action="nutrition-tab" data-id="${id}" aria-pressed="${id === state.tab}">${label}</button>`,
    )
    .join("")}</div>
  ${content[state.tab](state, foods, options)}`;
}
