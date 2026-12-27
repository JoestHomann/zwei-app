import { escape as e } from "./domain.mjs";
import { sectionLinks } from "./views.mjs";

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
export const categories = {
  yogurts: "Yogurt",
  breads: "Bread",
  "breakfast-cereals": "Breakfast cereal",
  rice: "Rice",
  pastas: "Pasta",
  "canned-legumes": "Canned legumes",
};
export const retailers = {
  aldi: "ALDI",
  "aldi-sud": "ALDI Süd",
  "aldi-nord": "ALDI Nord",
  lidl: "Lidl",
  rewe: "REWE",
};
export const newNutritionState = () => ({
  rows: [],
  products: [],
  store: "aldi",
  category: "yogurts",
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
const kcal = (value) =>
  new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(value);
const options = (values, active) =>
  Object.entries(values)
    .map(
      ([key, title]) =>
        `<option value="${e(key)}"${key === active ? " selected" : ""}>${e(title)}</option>`,
    )
    .join("");

export function nutritionView(state) {
  return `<div class="heading"><h1>Nutrition</h1><p class="subtext">Calculate ingredients and compare similar supermarket products.</p></div>
  ${sectionLinks([
    ["Add an ingredient", "Calculator"],
    ["Supermarket finder", "Shopping"],
  ])}
  <section class="card hero"><h2>Your ingredient total</h2><div class="big" role="status">${kcal(mealCalories(state.rows))} <small>kcal</small></div><p class="subtext">${state.rows.length} ${state.rows.length === 1 ? "ingredient" : "ingredients"} · private, temporary calculation</p></section>
  <section class="card" data-section="Add an ingredient" tabindex="-1"><h2>Add an ingredient</h2><form class="form" data-form="nutrition-ingredient"><label>Ingredient<select name="ingredient" data-nutrition-ingredient>${ingredients.map(([name, value], i) => `<option value="${i}">${e(name)} · ${value} kcal/100 g</option>`).join("")}<option value="custom">Use a package label</option></select></label><div data-nutrition-custom hidden><label>Food name<input name="name" maxlength="100" placeholder="e.g. Plain yogurt"></label><label>Energy (kcal per 100 g)<input name="energy" type="number" min="0" max="900" step="any" placeholder="e.g. 65"></label></div><label>Amount (grams)<input name="grams" type="number" min="0.1" max="10000" step="any" required inputmode="decimal" placeholder="200"></label><div class="quick-values" role="group" aria-label="Quick amounts">${[50, 100, 150, 200].map((n) => `<button type="button" class="secondary" data-action="set-grams" data-id="${n}" aria-label="${n} grams">${n} g</button>`).join("")}</div><button class="primary full" type="submit">Add ingredient</button><p class="calculation-total" role="status">Total <strong>${kcal(mealCalories(state.rows))} kcal</strong></p></form><p class="note">Choose the cooked or dry weight as measured. Generic values are estimates from USDA FoodData Central; package labels may differ.</p><a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer">Food data source</a></section>
  <section class="card"><h2>Your ingredients</h2>${state.rows.length ? `<ul class="list">${state.rows.map((row, i) => `<li><div class="row"><div><strong>${e(row.name)}</strong><div class="small">${kcal(row.grams)} g · ${kcal(row.per100)} kcal/100 g</div></div><span class="metric">${kcal(ingredientCalories(row.grams, row.per100))} <small>kcal</small></span></div><div class="lane-track share" aria-hidden="true"><span style="width:${energyShare(row, state.rows)}%"></span></div><button class="secondary icon-btn" data-action="nutrition-remove" data-id="${i}" aria-label="Remove ${e(row.name)}" type="button">Remove</button></li>`).join("")}</ul><button class="secondary full" data-action="nutrition-clear" type="button">Clear calculation</button>` : '<p class="empty">Add ingredients to calculate the total.</p>'}</section>
  <section class="card" data-section="Supermarket finder" tabindex="-1"><h2>Supermarket finder</h2><p class="subtext">Compare products in the same category by their reported Nutri-Score, energy, sugar, saturated fat and salt per 100 g.</p><form class="form" data-form="nutrition-search"><label>Retailer<select name="store">${options(retailers, state.store)}</select></label><label>Product category<select name="category">${options(categories, state.category)}</select></label><button class="solid full" type="submit">Find products</button></form><p class="note">Open Food Facts data is community-maintained. Stock and labels can vary. Nutri-Score is a comparison aid, not individual dietary advice.</p><div role="status">${e(state.status)}</div>${state.products.map((p, i) => `<article class="nutrition-product"><div class="row"><div><strong>${e(p.name)}</strong><div class="small">${e(p.brand || "Brand not listed")}</div></div><span class="tag">Nutri-Score ${e(p.grade?.toUpperCase() || "Unknown")}</span></div><p class="small">Energy: ${p.energy == null ? "–" : kcal(p.energy) + " kcal"} · Sugar: ${p.sugar == null ? "–" : kcal(p.sugar) + " g"} · Saturated fat: ${p.saturated == null ? "–" : kcal(p.saturated) + " g"} · Salt: ${p.salt == null ? "–" : kcal(p.salt) + " g"} / 100 g</p><div class="actions">${p.energy != null ? `<button type="button" class="secondary" data-action="nutrition-product" data-id="${i}">Use in calculator</button>` : ""}<a href="https://world.openfoodfacts.org/product/${e(p.code)}" target="_blank" rel="noopener noreferrer">Product details</a></div></article>`).join("")}<p class="note"><a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener noreferrer">Open Food Facts</a> · Community database, ODbL.</p></section>
  <section class="card"><h2>Shopping ideas</h2><p class="subtext">Try comparing plain skyr with sweetened alternatives. These retailer-listed examples are available as a reference even when live search is offline.</p>${shoppingPicks.map(([store, name, detail, url]) => `<article class="nutrition-product"><p class="eyebrow">${e(store)}</p><strong>${e(name)}</strong><p class="small">${e(detail)}</p><a href="${e(url)}" target="_blank" rel="noopener noreferrer">Retailer source</a></article>`).join("")}<p class="note">Compare similar foods per 100 g using the package label. <a href="https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/how-to-read-food-labels/" target="_blank" rel="noopener noreferrer">Food label guide</a></p></section>`;
}
