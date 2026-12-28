import { HttpError, validate } from "./validation.mjs";
import { retailers } from "../web/nutrition.mjs";

// The search service answers reliably without an account; the older search on
// world.openfoodfacts.org turns anonymous requests away when it is busy.
const searchUrl = "https://search.openfoodfacts.org/search";
const productUrl = "https://world.openfoodfacts.org/api/v2/product/";
const fields =
  "code,product_name,product_name_de,brands,nutriscore_grade,nutriments,serving_quantity";
const day = 86400000;

// Stores and brands are free text in the source, so every common spelling is asked for.
const storeNames = {
  aldi: ["Aldi", "Aldi Süd", "Aldi Nord", "aldi-sud", "aldi-nord"],
  lidl: ["Lidl"],
  rewe: ["Rewe"],
  edeka: ["Edeka"],
  kaufland: ["Kaufland"],
  penny: ["Penny"],
  netto: ["Netto", "Netto Marken-Discount"],
  dm: ["dm"],
  rossmann: ["Rossmann"],
};
const ownBrands = {
  aldi: ["aldi", "milsani"],
  lidl: ["lidl", "milbona"],
  rewe: ["rewe", "ja", "rewe-bio", "rewe-beste-wahl"],
  edeka: ["edeka", "gut-gunstig"],
  kaufland: ["kaufland", "k-classic"],
  penny: ["penny"],
  netto: ["netto"],
  dm: ["dm", "dmbio"],
  rossmann: ["rossmann", "enerbio"],
};
const spellings = (names) => [
  ...new Set(names.flatMap((n) => [n, n.toLowerCase(), n.toUpperCase()])),
];
const words = (value) =>
  (String(value ?? "").match(/[\p{L}\p{N}]+/gu) ?? []).map((word) =>
    word.toLowerCase(),
  );

export function productQuery(terms, store) {
  const wanted = terms.map((term) => `(${term} OR brands:"xx:${term}")`);
  const sold = store
    ? [
        `(${[
          ...spellings(storeNames[store]).map((name) => `stores:"${name}"`),
          ...ownBrands[store].map((brand) => `brands:"xx:${brand}"`),
        ].join(" OR ")})`,
      ]
    : [];
  return [...wanted, 'countries:"en:germany"', ...sold].join(" ");
}

const amount = (value, max) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= max
    ? Math.round(value * 10) / 10
    : null;
function brandName(brands) {
  const brand = (
    Array.isArray(brands) ? brands : String(brands ?? "").split(",")
  )
    .map((value) => String(value).replace(/^xx:/, "").trim())
    .find(Boolean);
  // Known brands arrive as lower-case identifiers such as "rewe-bio".
  return (brand ?? "")
    .replace(/^[\p{Ll}\p{N}-]+$/u, (id) =>
      id.replace(/-/g, " ").replace(/(^| )\p{Ll}/gu, (c) => c.toUpperCase()),
    )
    .slice(0, 120);
}

export function normalizeProduct(product) {
  const name = [product?.product_name_de, product?.product_name].find(
    (value) => typeof value === "string" && value.trim(),
  );
  if (!name || !/^\d{8,14}$/.test(String(product.code))) return null;
  const { nutriments = {} } = product;
  return {
    code: String(product.code),
    name: name.trim().slice(0, 100),
    brand: brandName(product.brands),
    grade: /^[a-e]$/.test(product.nutriscore_grade)
      ? product.nutriscore_grade
      : null,
    energy: amount(nutriments["energy-kcal_100g"], 900),
    protein: amount(nutriments.proteins_100g, 100),
    carbs: amount(nutriments.carbohydrates_100g, 100),
    sugar: amount(nutriments.sugars_100g, 100),
    fat: amount(nutriments.fat_100g, 100),
    saturated: amount(nutriments["saturated-fat_100g"], 100),
    salt: amount(nutriments.salt_100g, 100),
    // The two services answer with a number or a text.
    serving: amount(Number(product.serving_quantity ?? 0), 5000) || null,
  };
}

// Results arrive by popularity. Names that contain every word come first.
export function rankProducts(products, terms) {
  const seen = new Set();
  const complete = ({ name, brand }) => {
    const text = `${name} ${brand}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  };
  return (Array.isArray(products) ? products : [])
    .map(normalizeProduct)
    .filter((p) => p && !seen.has(p.code) && seen.add(p.code))
    .sort((a, b) => complete(b) - complete(a))
    .slice(0, 20);
}

export function createProductSource({
  fetcher = fetch,
  now = Date.now,
  perMinute = 30,
} = {}) {
  const cache = new Map();
  const pending = new Map();
  let requests = [];
  async function read(url) {
    requests = requests.filter((time) => now() - time < 60000);
    if (requests.length >= perMinute)
      throw new HttpError(
        429,
        "Product search is busy. Please try again in a minute.",
      );
    requests.push(now());
    const response = await fetcher(url, {
      headers: {
        "User-Agent": "ZWEI/0.1.0 (https://github.com/JoestHomann/zwei-app)",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Unavailable: ${response.status}`);
    return response.json();
  }
  async function find(query, size) {
    const url = new URL(searchUrl);
    url.search = new URLSearchParams({
      q: query,
      langs: "de",
      page_size: String(size),
      sort_by: "-unique_scans_n",
      fields,
    }).toString();
    const result = await read(url);
    if (!Array.isArray(result?.hits)) throw new Error("Unexpected answer");
    return result.hits;
  }
  // Keeps answers for a day and falls back to older ones while the source is down.
  function remember(key, work) {
    const cached = cache.get(key);
    if (cached && now() - cached.at < day) return cached.value;
    if (pending.has(key)) return pending.get(key);
    const running = work()
      .then((value) => {
        cache.delete(key);
        cache.set(key, { at: now(), value });
        if (cache.size > 500) cache.delete(cache.keys().next().value);
        return value;
      })
      .catch((error) => {
        if (cached) return cached.value;
        if (error instanceof HttpError) throw error;
        throw new HttpError(
          503,
          "Product data is not available right now. Try again or enter the values from the package.",
        );
      })
      .finally(() => pending.delete(key));
    pending.set(key, running);
    return running;
  }
  return {
    async search(text, store) {
      const terms = words(text).slice(0, 6);
      validate(
        terms.join("").length >= 2 && String(text).length <= 80,
        "Enter a product name with at least two letters.",
      );
      validate(
        !store || Object.hasOwn(retailers, store),
        "Choose a valid retailer.",
      );
      return remember(`search/${store ?? ""}/${terms.join(" ")}`, async () =>
        rankProducts(await find(productQuery(terms, store), 40), terms),
      );
    },
    async product(code) {
      validate(
        /^\d{8,14}$/.test(code ?? ""),
        "Enter the 8 to 14 digits below the barcode.",
      );
      return remember(`product/${code}`, async () => {
        try {
          const result = await read(
            new URL(`${productUrl}${code}?fields=${fields}`),
          );
          return normalizeProduct(result?.product);
        } catch (error) {
          if (error instanceof HttpError) throw error;
          return normalizeProduct((await find(`code:"${code}"`, 1))[0]);
        }
      });
    },
  };
}
