import { HttpError } from "./validation.mjs";
import { categories, retailers } from "../web/nutrition.mjs";

const cache = new Map();
const pending = new Map();
let requests = [];
const nutrient = (value) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;

export function normalizeProducts(products, retailer) {
  return (Array.isArray(products) ? products : [])
    .filter(
      (p) =>
        /^\d{8,14}$/.test(String(p.code)) &&
        typeof p.product_name === "string" &&
        p.product_name.trim() &&
        Array.isArray(p.stores_tags) &&
        p.stores_tags.some(
          (tag) =>
            typeof tag === "string" &&
            [retailer, `en:${retailer}`, `de:${retailer}`].includes(
              tag.toLowerCase(),
            ),
        ),
    )
    .map((p) => ({
      code: String(p.code),
      name: p.product_name.slice(0, 180),
      brand: String(p.brands ?? "").slice(0, 120),
      grade: /^[a-e]$/.test(p.nutriscore_grade) ? p.nutriscore_grade : null,
      energy:
        nutrient(p.nutriments?.["energy-kcal_100g"]) <= 900
          ? nutrient(p.nutriments?.["energy-kcal_100g"])
          : null,
      sugar: nutrient(p.nutriments?.sugars_100g),
      saturated: nutrient(p.nutriments?.["saturated-fat_100g"]),
      salt: nutrient(p.nutriments?.salt_100g),
    }))
    .sort(
      (a, b) =>
        (a.grade ?? "z").localeCompare(b.grade ?? "z") ||
        a.name.localeCompare(b.name),
    )
    .slice(0, 12);
}
export async function searchProducts(store, category, fetcher = fetch) {
  if (!Object.hasOwn(retailers, store) || !Object.hasOwn(categories, category))
    throw new HttpError(400, "Choose a valid retailer and category.");
  const key = `${store}/${category}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < 3600000) return cached.products;
  if (pending.has(key)) return pending.get(key);
  requests = requests.filter((time) => Date.now() - time < 60000);
  if (requests.length >= 8)
    throw new HttpError(
      429,
      "Product search is busy. Please try again in a minute.",
    );
  requests.push(Date.now());
  const work = (async () => {
    try {
      const url = new URL("https://world.openfoodfacts.org/api/v2/search");
      url.search = new URLSearchParams({
        countries_tags: "en:germany",
        stores_tags: store,
        categories_tags: `en:${category}`,
        page_size: "15",
        fields:
          "code,product_name,brands,stores_tags,nutriscore_grade,nutriments",
      }).toString();
      const response = await fetcher(url, {
        headers: {
          "User-Agent": "ZWEI/0.1.0 (https://github.com/JoestHomann/zwei-app)",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error("Unavailable");
      const products = normalizeProducts(
        (await response.json()).products,
        store,
      );
      cache.set(key, { at: Date.now(), products });
      return products;
    } catch {
      throw new HttpError(
        503,
        "Product data is temporarily unavailable. You can still use package labels in the calculator.",
      );
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, work);
  return work;
}
