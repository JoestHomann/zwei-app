import {
  escape as e,
  formatNumber as kcal,
  localDay,
  percent,
} from "./domain.mjs";
import { newSubmissionId } from "./drafts.mjs";
import { macroFigures, mealDetails, photoFrame, postTime } from "./feed.mjs";
import { ingredientGroups } from "./ingredients.mjs";
import { entryRow, row, section } from "./layout.mjs";
export { kcal };
export const ingredients = Object.values(ingredientGroups).flat();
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
const tabs = { meal: "Meal", products: "My products", find: "Find" };
const suggestions = ["Skyr", "Joghurt", "Vollkornbrot", "Haferflocken"];
// Details of the meal to save. Its identifier stays the same for every attempt.
export const newMealPost = () => ({
  id: newSubmissionId(),
  title: "",
  photo: null,
  values: {},
  // Null means today, also when the app stays open overnight.
  date: null,
  // Whether the partner also sees calories and nutrients. Null keeps the last choice.
  valuesShared: null,
  // Ingredients without values, from meals saved before these were kept.
  items: [],
  // The saved meal that is being corrected, and its photo.
  editing: null,
  photoId: null,
});
// Fills the builder with a saved meal, either to eat it again or to correct it.
export function mealFrom(post, { editing = false } = {}) {
  const complete =
    post.items.length > 0 && post.items.every((item) => item.per100 != null);
  return {
    rows: complete ? post.items.map((item) => ({ ...item })) : [],
    post: {
      ...newMealPost(),
      title: post.title,
      valuesShared: post.valuesShared,
      items: complete ? [] : post.items,
      values: Object.fromEntries(
        ["energy", ...nutrients].map((key) => [key, post[key]]),
      ),
      ...(editing
        ? { date: post.date, editing: post.id, photoId: post.photoId }
        : {}),
    },
  };
}
// Everything eaten on one day. Meals without a value are counted, not guessed.
export function dayTotal(posts, date) {
  const meals = posts.filter((post) => post.date === date);
  const sum = (key) => {
    const known = meals.filter((post) => post[key] != null);
    return known.length
      ? known.reduce((total, post) => total + post[key], 0)
      : null;
  };
  return {
    meals: meals.length,
    unknown: meals.filter((post) => post.energy == null).length,
    energy: sum("energy") ?? 0,
    ...Object.fromEntries(nutrients.map((key) => [key, sum(key)])),
  };
}
export const newNutritionState = () => ({
  tab: "meal",
  rows: [],
  post: newMealPost(),
  // Value of the ingredient chosen by a scan or search.
  selected: "0",
  // Ingredients suggested from a photo, waiting for review.
  estimate: null,
  // Prefilled details of a product that needs to be completed by hand.
  entry: null,
  query: "",
  store: "",
  products: [],
  status: "",
});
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
const option = (value, label, active) =>
  `<option value="${e(value)}"${value === active ? " selected" : ""}>${e(label)}</option>`;
const button = (text, action, cls = "secondary", id = "") =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}">${text}</button>`;
const link = (url, text) =>
  `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${text}</a>`;

// Resolves the value of the ingredient menu to a name and its energy.
export function chosenIngredient(value, foods) {
  if (value.startsWith("food:")) {
    const food = foods.find((item) => item.id === value.slice(5));
    return (
      food && {
        name: food.name,
        per100: food.energy,
        protein: food.protein ?? null,
        carbs: food.carbs ?? null,
        fat: food.fat ?? null,
      }
    );
  }
  const preset = ingredients[Number(value)];
  if (!preset) return undefined;
  const [name, per100, protein, carbs, fat] = preset;
  return { name, per100, protein, carbs, fat };
}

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
const amount = (label, name, value, max = 100, required = false) =>
  `<label>${label}<input name="${name}" type="number" min="0" max="${max}" step="any" inputmode="decimal" value="${e(value ?? "")}"${required ? " required" : ""}></label>`;

const manageUsage = link("https://chatgpt.com/settings/usage", "Manage usage");
function photoEstimate(chatgpt) {
  if (!chatgpt) return "";
  if (!chatgpt.connected)
    return `<p class="note">Estimate a dish from a photo with your ChatGPT plan. ${link("#profile", "Set up in Profile").replace(' target="_blank" rel="noopener noreferrer"', "")}</p>`;
  return `<label class="btn secondary full file-button">Estimate a dish from a photo<input type="file" accept="image/*" data-meal-photo></label><p class="note">Using ChatGPT plan. The photo is sent to OpenAI. ZWEI keeps it only if you save the meal with it. ${manageUsage}</p>`;
}
function reviewEstimate(items) {
  return section(
    "Check the estimate",
    `<p class="subtext">Estimates from a photo can be far off. Correct the amounts if you know them better.</p><form class="form" data-form="nutrition-estimate">${items.map((item, i) => `<fieldset class="estimate"><legend>Ingredient ${i + 1}</legend><label class="check"><input type="checkbox" name="use-${i}" checked><span>Include</span></label><label>Name<input name="name-${i}" maxlength="100" required value="${e(item.name)}"></label><div class="split"><label>Grams<input name="grams-${i}" type="number" min="0.1" max="10000" step="any" inputmode="decimal" required value="${e(item.grams)}"></label><label>kcal per 100 g<input name="energy-${i}" type="number" min="0" max="900" step="any" inputmode="decimal" required value="${e(item.per100)}"></label></div></fieldset>`).join("")}<p class="calculation-total">Estimated total <strong data-total>${kcal(mealCalories(items))} kcal</strong></p><button class="primary full" type="submit">Add to meal</button>${button("Discard", "nutrition-discard", "secondary full")}</form>`,
  );
}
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

function saveMeal({ rows, post }, partner, lastChoice) {
  const value = (label, name) =>
    amount(label, name, post.values[name], name === "energy" ? 50000 : 10000);
  const photo = post.photo
    ? `<div class="post-photo"><img src="${e(post.photo)}" alt="Your meal photo"></div>`
    : photoFrame(post.photoId, post.title);
  const showValues = post.valuesShared ?? lastChoice;
  const names = post.items.map((item) => e(item.name)).join(", ");
  const body = `<form class="form" data-form="nutrition-post" data-submission-id="${e(post.id)}">${photo ? `${photo}${button("Remove photo", "nutrition-photo-remove", "secondary full")}` : `<label class="btn secondary full file-button">Add a photo<input type="file" accept="image/*" data-post-photo></label>`}<label>What did you eat?<input name="title" maxlength="100" required value="${e(post.title)}" placeholder="Rice bowl with chicken"></label><label>Date<input name="date" type="date" required max="${localDay()}" value="${e(post.date ?? localDay())}"></label>${rows.length ? '<p class="note">Your ingredients and their values are saved with the meal.</p>' : `<p class="field-hint">Enter the values of the whole meal if you know them.</p><div class="split">${value("Energy (kcal)", "energy")}${value("Protein (g)", "protein")}${value("Carbs (g)", "carbs")}${value("Fat (g)", "fat")}</div>${names ? `<p class="note">Ingredients: ${names}</p>` : ""}`}${partner ? `<label class="check"><input type="checkbox" name="valuesShared"${showValues ? " checked" : ""}><span>Include calories and nutrients when shared<br><span class="field-hint">Without them, ${e(partner.name)} sees the photo, name and ingredients only.</span></span></label>` : ""}${
    post.editing
      ? `<button class="solid full" type="submit">Save changes</button>${button("Cancel", "nutrition-cancel", "secondary full")}`
      : partner
        ? `<button class="solid full" type="submit" value="share">Share with ${e(partner.name)}</button><button class="secondary full" type="submit" value="private">Save only for me</button>`
        : '<button class="solid full" type="submit" value="private">Save meal</button><p class="note">Only you can see this meal.</p>'
  }</form>`;
  if (rows.length || post.editing)
    return section(post.editing ? "Edit meal" : "Save this meal", body);
  // Without ingredients this is the less common way, so it stays closed until used.
  const begun =
    post.photo ||
    post.title ||
    Object.values(post.values).some((value) => value != null && value !== "");
  return `<div class="card rows"><details class="setting"${begun ? " open" : ""}><summary><span>Save a whole meal</span></summary><div class="setting-body">${body}</div></details></div>`;
}
function savedMeals(posts, partner) {
  const meal = (post) =>
    entryRow({
      title: e(post.title),
      meta: `${e(postTime(post.date, post.createdAt))} · ${post.shared ? (post.valuesShared === false ? "Shared without values" : "Shared") : "Private"}`,
      value:
        post.energy == null
          ? ""
          : `<span class="metric">${kcal(Math.round(post.energy))} <small>kcal</small></span>`,
      attributes: `data-entry="${e(post.id)}"`,
      body: `${mealDetails(post)}<div class="actions">${button("Eat again", "nutrition-again", "secondary", post.id)}${button("Edit", "nutrition-edit", "secondary", post.id)}${partner ? button(post.shared ? "Make private" : "Share", post.shared ? "nutrition-private" : "nutrition-share", "secondary", post.id) : ""}<button type="button" class="danger" data-action="nutrition-delete" data-id="${e(post.id)}" aria-label="Delete ${e(post.title)}">Delete</button></div>`,
    });
  const items = (list) =>
    `<div class="entries">${list.map(meal).join("")}</div>`;
  return section(
    "Your meals",
    posts.length
      ? items(posts.slice(0, 5)) +
          (posts.length > 5
            ? `<details><summary>Earlier meals (${posts.length - 5})</summary>${items(posts.slice(5))}</details>`
            : "")
      : '<p class="empty">Meals you save appear here.</p>',
  );
}
// What was eaten today leads the page. Yesterday stays visible for comparison.
function daySection(posts, goal) {
  const day = dayTotal(posts, localDay());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const before = dayTotal(posts, localDay(yesterday));
  const energy = Math.round(day.energy);
  const facts = [
    day.meals
      ? `${day.meals} ${day.meals === 1 ? "meal" : "meals"} today`
      : "No meals saved today",
    ...(goal.protein
      ? [`Protein ${kcal(Math.round(day.protein ?? 0))} of ${goal.protein} g`]
      : []),
    ...(before.meals
      ? [`Yesterday ${kcal(Math.round(before.energy))} kcal`]
      : []),
  ];
  return `<section class="meal-total" data-section="Today"><h2 class="sr-only">Today</h2><div class="big">${kcal(energy)} <small>${goal.energy ? `of ${kcal(goal.energy)} ` : ""}kcal</small></div>${goal.energy ? `<div class="progress lane-track" role="img" aria-label="${percent(energy, goal.energy)} % of your daily goal"><span style="width:${percent(energy, goal.energy)}%"></span></div>` : ""}<p class="subtext">${facts.join(" · ")}</p>${macroFigures(day)}${day.unknown ? `<p class="note">${day.unknown} ${day.unknown === 1 ? "meal has" : "meals have"} no energy value.</p>` : ""}</section>`;
}
const goalRow = (goal) =>
  `<div class="card rows">${row(
    "Daily goal · only for you",
    goal.energy
      ? `${kcal(goal.energy)} kcal`
      : goal.protein
        ? `${goal.protein} g protein`
        : "No goal",
    `<form class="form" data-form="nutrition-goal"><div class="split"><label>Energy (kcal)<input name="energy" type="number" min="1" max="20000" inputmode="numeric" value="${e(goal.energy ?? "")}"></label><label>Protein (g)<input name="protein" type="number" min="1" max="1000" inputmode="numeric" value="${e(goal.protein ?? "")}"></label></div><button class="solid full" type="submit">Save daily goal</button><p class="note">Both are optional. ZWEI does not suggest a goal and never shows it to your partner.</p></form>`,
  )}</div>`;

const basics = (selected) => {
  let i = 0;
  return Object.entries(ingredientGroups)
    .map(
      ([group, items]) =>
        `<optgroup label="${e(group)}">${items.map(([name, value]) => option(String(i++), `${name} · ${value} kcal/100 g`, selected)).join("")}</optgroup>`,
    )
    .join("");
};

function mealTab(state, foods, { chatgpt, partner, posts, goal }) {
  const nutrition = mealNutrition(state.rows);
  const total = kcal(nutrition.energy);
  const incomplete = state.rows.filter((row) =>
    nutrients.some((key) => row[key] == null),
  );
  const started = state.rows.length > 0;
  const lastChoice = posts.find((post) => post.shared)?.valuesShared !== false;
  return `${daySection(posts, goal)}
  ${
    started
      ? section(
          "This meal",
          `<div class="big" role="status">${total} <small>kcal</small></div><p class="small">${state.rows.length} ${state.rows.length === 1 ? "ingredient" : "ingredients"} · not saved yet</p>${macroFigures(nutrition)}${incomplete.length ? `<p class="note">Some nutrients are missing for ${e(incomplete.map((item) => item.name).join(", "))}.</p>` : ""}<ul class="list ingredients">${state.rows.map((item, i) => `<li class="row"><div><strong>${e(item.name)}</strong><div class="small">${kcal(item.grams)} g · ${kcal(ingredientCalories(item.grams, item.per100))} kcal</div></div><button class="secondary icon-btn" data-action="nutrition-remove" data-id="${i}" aria-label="Remove ${e(item.name)}" type="button">Remove</button></li>`).join("")}</ul>${state.rows.length > 1 ? button("Clear meal", "nutrition-clear", "secondary full") : ""}`,
        )
      : ""
  }
  ${
    state.estimate
      ? reviewEstimate(state.estimate)
      : section(
          "Add an ingredient",
          `${scanButton()}${photoEstimate(chatgpt)}<p class="or">or choose from the list</p><form class="form" data-form="nutrition-ingredient"><label>Ingredient<select name="ingredient">${foods.length ? `<optgroup label="My products">${foods.map((food) => option(`food:${food.id}`, `${food.name} · ${kcal(food.energy)} kcal/100 g`, state.selected)).join("")}</optgroup>` : ""}${basics(state.selected)}</select></label><label>Amount (grams)<input name="grams" type="number" min="0.1" max="10000" step="any" required inputmode="decimal" placeholder="200"></label><div class="quick-values" role="group" aria-label="Quick amounts">${[50, 100, 150, 200].map((n) => `<button type="button" class="secondary" data-action="set-grams" data-id="${n}" aria-label="${n} grams">${n} g</button>`).join("")}</div><button class="solid full" type="submit">Add ingredient</button></form><p class="note">Choose the cooked or dry weight as measured. Basics are ${link("https://fdc.nal.usda.gov/", "USDA estimates")}; package labels may differ.</p>`,
        )
  }
  ${state.estimate ? "" : saveMeal(state, partner, lastChoice)}
  ${savedMeals(posts, partner)}
  ${goalRow(goal)}`;
}

function productsTab(state, foods) {
  const entry = state.entry ?? {};
  return `<section class="scan-intro"><p class="subtext">Scan the barcode once. The product is saved for you and ready for your next meal.</p>${scanButton()}</section>
  <div class="card rows"><details class="setting"${state.entry ? " open" : ""}><summary><span>Enter a product manually</span></summary><div class="setting-body">${entry.message ? `<p class="note" role="status">${e(entry.message)}</p>` : ""}<form class="form" data-form="nutrition-food"><label>Product name<input name="name" maxlength="100" required value="${e(entry.name ?? "")}" placeholder="e.g. Plain yogurt"></label><label>Brand (optional)<input name="brand" maxlength="120" value="${e(entry.brand ?? "")}"></label><label>Barcode (optional)<input name="code" inputmode="numeric" pattern="[0-9]{8,14}" maxlength="14" title="8 to 14 digits" value="${e(entry.code ?? "")}"></label><p class="field-hint">Values per 100 g or 100 ml, as printed on the package.</p>${amount("Energy (kcal)", "energy", entry.energy, 900, true)}<div class="split">${amount("Protein (g)", "protein", entry.protein)}${amount("Carbs (g)", "carbs", entry.carbs)}${amount("Sugar (g)", "sugar", entry.sugar)}${amount("Fat (g)", "fat", entry.fat)}${amount("Saturated fat (g)", "saturated", entry.saturated)}${amount("Salt (g)", "salt", entry.salt)}</div><button class="solid full" type="submit">Save product</button></form></div></details></div>
  ${section(
    "Saved products",
    foods.length
      ? `<p class="subtext">Per 100 g. Only visible to you.</p><div class="entries">${foods.map((food) => product(food, button("Add to meal", "nutrition-use", "secondary", food.id) + `<button type="button" class="danger" data-action="nutrition-forget" data-id="${e(food.id)}" aria-label="Remove ${e(food.name)}">Remove</button>`)).join("")}</div>`
      : '<p class="empty">Products you scan or save appear here.</p>',
  )}`;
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
      )}</select></label><button class="primary full" type="submit">Find products</button></form><div class="chips" role="group" aria-label="Suggestions">${suggestions.map((text) => button(e(text), "nutrition-suggest", "secondary", text)).join("")}</div><p class="search-status" role="status">${e(state.status)}</p>${state.products.length ? `<p class="small">Per 100 g</p><div class="entries">${state.products.map((p, i) => product(p, button("Add to meal", "nutrition-product", "secondary", i) + link(`https://world.openfoodfacts.org/product/${p.code}`, "Details"))).join("")}</div>` : ""}<p class="note">Products sold in Germany from ${link("https://de.openfoodfacts.org/", "Open Food Facts")}, a community database (ODbL). Store information is incomplete and labels can change. Nutri-Score is a comparison aid, not dietary advice.</p>`,
  )}`;
}

export function nutritionView(
  state,
  foods = [],
  {
    chatgpt = null,
    partner = null,
    posts = [],
    goal = { energy: null, protein: null },
  } = {},
) {
  const content = { meal: mealTab, products: productsTab, find: findTab };
  return `<div class="heading"><h1>Nutrition</h1></div>
  <div class="tabs" role="group" aria-label="Nutrition pages">${Object.entries(
    tabs,
  )
    .map(
      ([id, label]) =>
        `<button type="button" data-action="nutrition-tab" data-id="${id}" aria-pressed="${id === state.tab}">${label}</button>`,
    )
    .join("")}</div>
  ${content[state.tab](state, foods, { chatgpt, partner, posts, goal })}`;
}
