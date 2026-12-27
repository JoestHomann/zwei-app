import test from "node:test";
import assert from "node:assert/strict";
import {
  ingredientCalories,
  mealCalories,
  nutritionView,
  newNutritionState,
} from "../web/nutrition.mjs";
import { normalizeProducts, searchProducts } from "../server/nutrition.mjs";

test("ingredient calculations distinguish cooked from dry rice and total multiple ingredients", () => {
  assert.equal(ingredientCalories(200, 130), 260);
  assert.equal(ingredientCalories(200, 365), 730);
  assert.equal(
    mealCalories([
      { grams: 200, per100: 130 },
      { grams: 50, per100: 89 },
    ]),
    304.5,
  );
  assert.throws(() => ingredientCalories(-1, 130), RangeError);
  assert.throws(() => ingredientCalories(100, NaN), RangeError);
  assert.match(nutritionView(newNutritionState()), /Supermarket finder/);
});

test("product search filters retailer tags, sorts known grades and preserves missing values", async () => {
  const rows = [
    {
      code: "12345678",
      product_name: "Plain",
      brands: "Example",
      stores_tags: ["lidl"],
      nutriscore_grade: "a",
      nutriments: { "energy-kcal_100g": 60 },
    },
    { code: "87654321", product_name: "Other", stores_tags: ["rewe"] },
  ];
  const result = normalizeProducts(rows, "lidl");
  assert.equal(result.length, 1);
  assert.equal(result[0].sugar, null);
  assert.equal(result[0].energy, 60);
  const products = await searchProducts("lidl", "yogurts", async (url) => {
    assert.equal(url.searchParams.get("stores_tags"), "lidl");
    assert.equal(url.searchParams.get("categories_tags"), "en:yogurts");
    return { ok: true, json: async () => ({ products: rows }) };
  });
  assert.deepEqual(products, result);
  await assert.rejects(searchProducts("invalid", "yogurts"), { status: 400 });
});
