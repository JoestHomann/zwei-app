import { escape as e } from "./domain.mjs";
export const ingredients = [
  ["White rice, cooked", 130],
  ["White rice, dry", 365],
  ["Banana, raw", 89],
  ["Apple, raw", 52],
  ["Oats, dry", 379],
  ["Egg, raw", 143],
  ["Pasta, cooked", 158],
  ["Chicken breast, cooked, skinless", 165],
  ["Potato, boiled", 87],
  ["Olive oil", 884],
];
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
const tabs = { meal: "Meal", products: "My products", find: "Find" };
const suggestions = ["Skyr", "Joghurt", "Vollkornbrot", "Haferflocken"];
export const newNutritionState = () => ({
  tab: "meal",
  rows: [],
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
const shoppingPicks = [
  [
    "ALDI Süd",
    "Milsani plain skyr",
    "64 kcal/100 g on the retailer listing. Check the current package.",
    "https://www.aldi-sued.de/produkt/milsani-skyr-500-g-000000000000203092",
  ],
  [
    "Lidl",
    "Milbona plain skyr",
    "Compare the plain version with flavoured varieties using the package's sugar and protein values.",
    "https://unternehmen.lidl.de/content/download/146746/file/251113_Lidl_PI_Preissenkung%20Mopro.docx.pdf",
  ],
  [
    "REWE",
    "REWE Bio plain skyr",
    "Retailer listing: 60 kcal, 3.5 g sugar and 11 g protein per 100 g; check the current package.",
    "https://www.rewe.de/shop/p/rewe-bio-skyr-natur-400g/8354670",
  ],
];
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
const energyShare = (row, rows) => {
  const total = mealCalories(rows);
  return total > 0
    ? Math.round((ingredientCalories(row.grams, row.per100) / total) * 100)
    : 0;
};
export const kcal = (value) =>
  new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(value);
const option = (value, label, active) =>
  `<option value="${e(value)}"${value === active ? " selected" : ""}>${e(label)}</option>`;
const button = (text, action, cls = "secondary", id = "") =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}">${text}</button>`;
const card = (title, body, cls = "") =>
  `<section class="card ${cls}"><h2>${title}</h2>${body}</section>`;
const link = (url, text) =>
  `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${text}</a>`;

// Resolves the value of the ingredient menu to a name and its energy.
export function chosenIngredient(value, foods) {
  if (value.startsWith("food:")) {
    const food = foods.find((item) => item.id === value.slice(5));
    return food && { name: food.name, per100: food.energy };
  }
  const preset = ingredients[Number(value)];
  return preset && { name: preset[0], per100: preset[1] };
}

const facts = (p) =>
  [
    ["Protein", p.protein],
    ["Sugar", p.sugar],
    ["Saturated fat", p.saturated],
    ["Salt", p.salt],
  ]
    .filter(([, value]) => value != null)
    .map(([label, value]) => `${label} ${kcal(value)} g`)
    .join(" · ");
const product = (p, actions) =>
  `<li><div class="row"><div><strong>${e(p.name)}</strong><div class="small">${[p.brand && e(p.brand), p.grade && `Nutri-Score ${e(p.grade.toUpperCase())}`].filter(Boolean).join(" · ") || "Brand not listed"}</div></div><span class="metric">${p.energy == null ? "–" : kcal(p.energy)} <small>kcal</small></span></div>${facts(p) ? `<p class="small product-facts">${facts(p)}</p>` : ""}<div class="actions">${actions}</div></li>`;

const scanButton = (cls = "primary full") =>
  button("Scan a product", "nutrition-scan", cls);
const amount = (label, name, value, max = 100, required = false) =>
  `<label>${label}<input name="${name}" type="number" min="0" max="${max}" step="any" inputmode="decimal" value="${e(value ?? "")}"${required ? " required" : ""}></label>`;

const manageUsage = link("https://chatgpt.com/settings/usage", "Manage usage");
function photoEstimate(chatgpt) {
  if (!chatgpt) return "";
  if (!chatgpt.connected)
    return `<p class="note">Estimate a dish from a photo with your ChatGPT plan. ${link("#profile", "Set up in Profile").replace(' target="_blank" rel="noopener noreferrer"', "")}</p>`;
  return `<label class="btn secondary full file-button">Estimate a dish from a photo<input type="file" accept="image/*" data-meal-photo></label><p class="note">Using ChatGPT plan. The photo is sent to OpenAI and not saved in ZWEI. ${manageUsage}</p>`;
}
function reviewEstimate(items) {
  return card(
    "Check the estimate",
    `<p class="subtext">Estimates from a photo can be far off. Correct the amounts if you know them better.</p><form class="form" data-form="nutrition-estimate">${items.map((item, i) => `<fieldset class="estimate"><legend>Ingredient ${i + 1}</legend><label class="check"><input type="checkbox" name="use-${i}" checked><span>Include</span></label><label>Name<input name="name-${i}" maxlength="100" required value="${e(item.name)}"></label><div class="split"><label>Grams<input name="grams-${i}" type="number" min="0.1" max="10000" step="any" inputmode="decimal" required value="${e(item.grams)}"></label><label>kcal per 100 g<input name="energy-${i}" type="number" min="0" max="900" step="any" inputmode="decimal" required value="${e(item.per100)}"></label></div></fieldset>`).join("")}<p class="calculation-total">Estimated total <strong data-total>${kcal(mealCalories(items))} kcal</strong></p><button class="primary full" type="submit">Add to meal</button>${button("Discard", "nutrition-discard", "secondary full")}</form>`,
  );
}
// Reads the reviewed ingredients. Throws when a value is out of range.
export function reviewedIngredients(values, count) {
  return Array.from({ length: count }, (_, i) => i)
    .filter((i) => values[`use-${i}`])
    .map((i) => {
      const row = {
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

function mealTab(state, foods, chatgpt) {
  const total = kcal(mealCalories(state.rows));
  return `<section class="card hero"><h2>Your meal</h2><div class="big" role="status">${total} <small>kcal</small></div><p class="subtext">${state.rows.length} ${state.rows.length === 1 ? "ingredient" : "ingredients"} · private, temporary calculation</p></section>
  ${
    state.estimate
      ? reviewEstimate(state.estimate)
      : card(
          "Add an ingredient",
          `${scanButton()}${photoEstimate(chatgpt)}<form class="form" data-form="nutrition-ingredient"><label>Ingredient<select name="ingredient">${foods.length ? `<optgroup label="My products">${foods.map((food) => option(`food:${food.id}`, `${food.name} · ${kcal(food.energy)} kcal/100 g`, state.selected)).join("")}</optgroup>` : ""}<optgroup label="Basics">${ingredients.map(([name, value], i) => option(String(i), `${name} · ${value} kcal/100 g`, state.selected)).join("")}</optgroup></select></label><label>Amount (grams)<input name="grams" type="number" min="0.1" max="10000" step="any" required inputmode="decimal" placeholder="200"></label><div class="quick-values" role="group" aria-label="Quick amounts">${[50, 100, 150, 200].map((n) => `<button type="button" class="secondary" data-action="set-grams" data-id="${n}" aria-label="${n} grams">${n} g</button>`).join("")}</div><button class="solid full" type="submit">Add ingredient</button></form><p class="note">Choose the cooked or dry weight as measured. Basics are ${link("https://fdc.nal.usda.gov/", "USDA estimates")}; package labels may differ.</p>`,
        )
  }
  ${card(
    "Your ingredients",
    state.rows.length
      ? `<ul class="list">${state.rows.map((row, i) => `<li><div class="row"><div><strong>${e(row.name)}</strong><div class="small">${kcal(row.grams)} g · ${kcal(row.per100)} kcal/100 g</div></div><span class="metric">${kcal(ingredientCalories(row.grams, row.per100))} <small>kcal</small></span></div><div class="lane-track share" aria-hidden="true"><span style="width:${energyShare(row, state.rows)}%"></span></div><button class="secondary icon-btn" data-action="nutrition-remove" data-id="${i}" aria-label="Remove ${e(row.name)}" type="button">Remove</button></li>`).join("")}</ul>${button("Clear calculation", "nutrition-clear", "secondary full")}`
      : '<p class="empty">Add ingredients to calculate the total.</p>',
  )}`;
}

function productsTab(state, foods) {
  const entry = state.entry ?? {};
  return `${card(
    "Add a product",
    `<p class="subtext">Scan the barcode once. The product is saved for you and ready for your next meal.</p>${scanButton()}<details${state.entry ? " open" : ""}><summary>Enter a product manually</summary>${entry.message ? `<p class="note" role="status">${e(entry.message)}</p>` : ""}<form class="form" data-form="nutrition-food"><label>Product name<input name="name" maxlength="100" required value="${e(entry.name ?? "")}" placeholder="e.g. Plain yogurt"></label><label>Brand (optional)<input name="brand" maxlength="120" value="${e(entry.brand ?? "")}"></label><label>Barcode (optional)<input name="code" inputmode="numeric" pattern="[0-9]{8,14}" maxlength="14" title="8 to 14 digits" value="${e(entry.code ?? "")}"></label><p class="field-hint">Values per 100 g or 100 ml, as printed on the package.</p>${amount("Energy (kcal)", "energy", entry.energy, 900, true)}<div class="split">${amount("Protein (g)", "protein", entry.protein)}${amount("Sugar (g)", "sugar", entry.sugar)}${amount("Saturated fat (g)", "saturated", entry.saturated)}${amount("Salt (g)", "salt", entry.salt)}</div><button class="solid full" type="submit">Save product</button></form></details>`,
  )}
  ${card(
    "Saved products",
    foods.length
      ? `<p class="subtext">Per 100 g. Only visible to you.</p><ul class="list">${foods.map((food) => product(food, button("Add to meal", "nutrition-use", "secondary", food.id) + `<button type="button" class="danger" data-action="nutrition-forget" data-id="${e(food.id)}" aria-label="Remove ${e(food.name)}">Remove</button>`)).join("")}</ul>`
      : '<p class="empty">Products you scan or save appear here.</p>',
  )}`;
}

function findTab(state) {
  return `${card(
    "Find a product",
    `<form class="form" data-form="nutrition-search"><label>Product or brand<input name="query" type="search" enterkeyhint="search" autocomplete="off" minlength="2" maxlength="80" required value="${e(state.query)}" placeholder="e.g. Skyr"></label><label>Store<select name="store">${option("", "All stores in Germany", state.store)}${Object.entries(
      retailers,
    )
      .map(([value, label]) => option(value, label, state.store))
      .join(
        "",
      )}</select></label><button class="primary full" type="submit">Find products</button></form><div class="chips" role="group" aria-label="Suggestions">${suggestions.map((text) => button(e(text), "nutrition-suggest", "secondary", text)).join("")}</div><p class="search-status" role="status">${e(state.status)}</p>${state.products.length ? `<p class="small">Per 100 g</p><ul class="list">${state.products.map((p, i) => product(p, button("Add to meal", "nutrition-product", "secondary", i) + link(`https://world.openfoodfacts.org/product/${p.code}`, "Details"))).join("")}</ul>` : ""}<p class="note">Products sold in Germany from ${link("https://de.openfoodfacts.org/", "Open Food Facts")}, a community database (ODbL). Store information is incomplete and labels can change. Nutri-Score is a comparison aid, not dietary advice.</p>`,
  )}
  <details class="card"><summary>Shopping ideas</summary><p class="subtext">Compare plain skyr with sweetened alternatives, using the values per 100 g on the package.</p>${shoppingPicks.map(([store, name, detail, url]) => `<article class="nutrition-product"><p class="eyebrow">${e(store)}</p><strong>${e(name)}</strong><p class="small">${e(detail)}</p>${link(url, "Retailer source")}</article>`).join("")}<p class="note">${link("https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/how-to-read-food-labels/", "Food label guide")}</p></details>`;
}

export function nutritionView(state, foods = [], chatgpt = null) {
  const content = { meal: mealTab, products: productsTab, find: findTab };
  return `<div class="heading"><h1>Nutrition</h1><p class="subtext">Scan products and see what your meal adds up to.</p></div>
  <div class="tabs" role="group" aria-label="Nutrition pages">${Object.entries(
    tabs,
  )
    .map(
      ([id, label]) =>
        `<button type="button" data-action="nutrition-tab" data-id="${id}" aria-pressed="${id === state.tab}">${label}</button>`,
    )
    .join("")}</div>
  ${content[state.tab](state, foods, chatgpt)}`;
}
