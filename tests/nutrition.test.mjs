import test from "node:test";
import assert from "node:assert/strict";
import {
  chosenIngredient,
  ingredientCalories,
  mealCalories,
  newNutritionState,
  nutritionView,
} from "../web/nutrition.mjs";
import {
  createProductSource,
  productQuery,
  rankProducts,
} from "../server/nutrition.mjs";
import { readBarcode } from "../web/vendor/barcode.mjs";
import { createApp } from "../server/index.mjs";
import { seedTestAccounts, testAccounts } from "../scripts/test-accounts.mjs";

const skyr = {
  code: "4056489000001",
  product_name: "Skyr plain",
  product_name_de: "Skyr Natur",
  brands: ["xx:milbona", "xx:lidl"],
  nutriscore_grade: "a",
  nutriments: { "energy-kcal_100g": 62.44, proteins_100g: 11 },
};
const answer = (body, status = 200) =>
  new Response(JSON.stringify(body), { status });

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
});

test("nutrition shows one page at a time and offers saved products as ingredients", () => {
  const food = {
    id: "a1",
    code: "4056489000001",
    name: "<Skyr>",
    brand: "",
    energy: 62,
    protein: 11,
  };
  const state = { ...newNutritionState(), selected: "food:a1" };
  const page = (tab) => nutritionView({ ...state, tab }, [food]);
  assert.match(page("meal"), /<option value="food:a1" selected>&lt;Skyr&gt;/);
  assert.doesNotMatch(page("meal"), /Find a product|Saved products/);
  assert.match(page("products"), /Saved products[\s\S]*Protein 11 g/);
  assert.match(page("find"), /All stores in Germany/);
  assert.deepEqual(chosenIngredient("food:a1", [food]), {
    name: "<Skyr>",
    per100: 62,
    protein: 11,
    carbs: null,
    fat: null,
  });
  assert.equal(chosenIngredient("food:gone", [food]), undefined);
  assert.equal(chosenIngredient("0", []).per100, 130);
});

test("product search is limited to Germany and cannot be changed by the entered text", () => {
  const query = productQuery(["skyr"], "lidl");
  assert.match(query, /^\(skyr OR brands:"xx:skyr"\) countries:"en:germany"/);
  assert.match(query, /stores:"LIDL" OR brands:"xx:lidl"/);
  assert.doesNotMatch(productQuery(["skyr"], null), /stores:/);
});

test("search results prefer matching names, drop unusable entries and keep missing values", () => {
  const result = rankProducts(
    [
      { ...skyr, code: "11111111", product_name_de: "Pesto" },
      skyr,
      skyr,
      { code: "22222222" },
      { ...skyr, code: "x" },
    ],
    ["skyr"],
  );
  assert.deepEqual(
    result.map((p) => p.name),
    ["Skyr Natur", "Pesto"],
  );
  assert.deepEqual(result[0], {
    code: "4056489000001",
    name: "Skyr Natur",
    brand: "Milbona",
    grade: "a",
    energy: 62.4,
    protein: 11,
    carbs: null,
    sugar: null,
    fat: null,
    saturated: null,
    salt: null,
  });
});

test("product data is cached, survives an outage and reports one when nothing is known", async () => {
  let time = 0,
    online = true;
  const urls = [];
  const source = createProductSource({
    now: () => time,
    fetcher: async (url) => {
      urls.push(url);
      if (!online) return new Response("<html>", { status: 503 });
      return answer({ hits: [skyr] });
    },
  });
  const first = await source.search('Skyr" OR *', "lidl");
  assert.equal(first.length, 1);
  assert.equal(
    urls[0].searchParams.get("q"),
    productQuery(["skyr", "or"], "lidl"),
  );
  await source.search("skyr or", "lidl");
  assert.equal(urls.length, 1);
  online = false;
  time = 2 * 86400000;
  assert.deepEqual(await source.search("skyr or", "lidl"), first);
  await assert.rejects(source.search("quark", null), { status: 503 });
  await assert.rejects(source.search("a", null), { status: 400 });
  await assert.rejects(source.search("quark", "invalid"), { status: 400 });
});

test("a barcode lookup uses the search index when the product service is busy", async () => {
  const source = createProductSource({
    fetcher: async (url) =>
      url.hostname === "world.openfoodfacts.org"
        ? answer({}, url.pathname.endsWith("99999999") ? 404 : 503)
        : answer({ hits: [skyr] }),
  });
  assert.equal((await source.product(skyr.code)).name, "Skyr Natur");
  assert.equal(await source.product("99999999"), null);
  await assert.rejects(source.product("12"), { status: 400 });
});

test("the bundled reader recognizes an EAN-13 barcode", () => {
  const left =
    "0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011".split(
      " ",
    );
  const digits = "4006381333931";
  const parity = "LGLLGG";
  const flip = (bits) => bits.replace(/./g, (bit) => (bit === "0" ? "1" : "0"));
  const modules =
    "0".repeat(12) +
    "101" +
    [...digits.slice(1, 7)]
      .map((d, i) =>
        parity[i] === "L" ? left[d] : [...flip(left[d])].reverse().join(""),
      )
      .join("") +
    "01010" +
    [...digits.slice(7)].map((d) => flip(left[d])).join("") +
    "101" +
    "0".repeat(12);
  const width = modules.length * 3,
    height = 60;
  const image = new Uint8ClampedArray(width * height).map((_, i) =>
    modules[Math.floor((i % width) / 3)] === "1" ? 20 : 235,
  );
  assert.equal(readBarcode(image, width, height), digits);
  assert.equal(readBarcode(image.fill(235), width, height), null);
});

test("saved products are private, updated by barcode and exported", async (t) => {
  const origin = "http://127.0.0.1:4173";
  const mail = [];
  const server = createApp({
    dbPath: ":memory:",
    origin,
    sendMail: (message) => mail.unshift(message),
    productFetch: async () => answer({ hits: [skyr] }),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  await seedTestAccounts({
    url,
    origin,
    async takeMail(to) {
      for (;;) {
        const found = mail.find((message) => message.to === to);
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    },
  });
  const signIn = async ({ email, password }) => {
    const login = await fetch(url + "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ email, password }),
    });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const get = (path, headers = {}) =>
      fetch(url + "/api" + path, { headers: { cookie, ...headers } });
    const dashboard = async () => (await get("/dashboard")).json();
    const context = async () => {
      const d = await dashboard();
      return { "X-ZWEI-Actor": d.me.id, "X-ZWEI-Pair": d.pair.id };
    };
    const send = async (path, body, method = "POST") =>
      fetch(url + "/api" + path, {
        method,
        headers: {
          cookie,
          Origin: origin,
          "Content-Type": "application/json",
          ...(await context()),
        },
        body: JSON.stringify(body),
      });
    return { get, dashboard, context, send };
  };
  const [alex, sam] = await Promise.all(testAccounts.map(signIn));
  assert.equal(
    (await fetch(url + "/api/nutrition/products?q=skyr")).status,
    401,
  );
  const { products } = await (
    await alex.get("/nutrition/products?q=skyr")
  ).json();
  assert.equal((await alex.send("/foods", products[0])).status, 200);
  await alex.send("/foods", { ...products[0], energy: 60 });
  const manual = { id: "a".repeat(32), name: "Bakery roll", energy: 270 };
  await alex.send("/foods", manual);
  await alex.send("/foods", manual);
  assert.equal(
    (await alex.send("/foods", { name: "X", energy: 901 })).status,
    400,
  );
  const { foods } = await alex.dashboard();
  assert.deepEqual(
    foods.map((food) => [food.name, food.energy]),
    [
      ["Bakery roll", 270],
      ["Skyr Natur", 60],
    ],
  );
  assert.deepEqual((await sam.dashboard()).foods, []);
  const path = "/foods/" + foods[0].id;
  assert.equal((await sam.send(path, {}, "DELETE")).status, 404);
  assert.equal((await alex.send(path, {}, "DELETE")).status, 200);
  const exported = await (
    await alex.get("/export", await alex.context())
  ).json();
  assert.equal(exported.foods.length, 1);
});
