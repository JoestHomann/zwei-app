import test from "node:test";
import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  connectionFile,
  createChatGpt,
  issuer,
  planScope,
} from "../server/chatgpt.mjs";
import { createMealPhoto, parseEstimate } from "../server/meal-photo.mjs";
import { connect, verifyIdToken } from "../scripts/chatgpt.mjs";
import { createApp } from "../server/index.mjs";
import { seedTestAccounts, testAccounts } from "../scripts/test-accounts.mjs";
import {
  newNutritionState,
  nutritionView,
  reviewedIngredients,
} from "../web/nutrition.mjs";
import { profile } from "../web/views.mjs";

const answer = (body, status = 200) =>
  new Response(JSON.stringify(body), { status });
const events = (...list) =>
  new Response(list.map((x) => `data: ${JSON.stringify(x)}\n\n`).join(""));
const meal =
  '{"items":[{"name":"Rice, cooked","grams":180.4,"energy":130,"protein":2.68,"carbs":28.2}]}';
const completed = () =>
  events(
    { type: "response.output_text.delta", delta: meal.slice(0, 20) },
    { type: "response.output_text.delta", delta: meal.slice(20) },
    { type: "response.completed" },
  );
const image = "data:image/jpeg;base64,/9j/4AAQ";
const connection = (extra = {}) => ({
  clientId: "oaiapp_1",
  subject: "s",
  email: "plan@example.test",
  accessToken: "access-1",
  refreshToken: "refresh-1",
  scopes: `openid ${planScope}`,
  expiresAt: Date.now() + 3600000,
  ...extra,
});
function temporaryFile(t) {
  const dir = mkdtempSync(join(tmpdir(), "zwei-chatgpt-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "private", "chatgpt.json");
}
const question = { instructions: "i", prompt: "p", image, format: {} };

test("connections are stored privately per account with a stable host id", (t) => {
  const path = temporaryFile(t);
  const file = connectionFile(path);
  const host = file.hostId();
  file.set("Alex@Example.test", connection());
  assert.equal(file.hostId(), host);
  assert.equal(file.get("alex@example.test").clientId, "oaiapp_1");
  assert.equal(file.get("sam@example.test"), null);
  if (process.platform !== "win32")
    assert.equal(statSync(path).mode & 0o777, 0o600);
});

test("an expired token is refreshed once for parallel requests and replaced", async (t) => {
  const path = temporaryFile(t);
  connectionFile(path).set("a", connection({ expiresAt: 0 }));
  const calls = [];
  const chatgpt = createChatGpt({
    path,
    fetcher: async (url, options) => {
      calls.push([String(url), options]);
      if (url.endsWith("/oauth/token"))
        return answer({
          access_token: "access-2",
          refresh_token: "refresh-2",
          expires_in: 3600,
        });
      if (url.endsWith("/models"))
        return answer({
          models: [
            { slug: "hidden", visibility: "hide" },
            { slug: "shown", visibility: "list" },
          ],
        });
      return completed();
    },
  });
  const results = await Promise.all([
    chatgpt.ask("a", question),
    chatgpt.ask("a", question),
  ]);
  assert.deepEqual(results, [meal, meal]);
  const refreshes = calls.filter(([url]) => url.endsWith("/oauth/token"));
  assert.equal(refreshes.length, 1);
  assert.match(refreshes[0][1].body, /refresh_token=refresh-1/);
  assert.equal(connectionFile(path).get("a").refreshToken, "refresh-2");
  const [, sent] = calls.find(([url]) => url.endsWith("/responses"));
  const body = JSON.parse(sent.body);
  assert.equal(sent.headers.Authorization, "Bearer access-2");
  assert.equal(body.model, "shown");
  assert.equal(body.store, false);
  assert.equal(body.stream, true);
  assert.equal(body.input[0].content[1].image_url, image);
});

test("a revoked connection is removed but an outage keeps it", async (t) => {
  const path = temporaryFile(t);
  const file = connectionFile(path);
  file.set("a", connection({ expiresAt: 0 }));
  let reply = () => answer({}, 502);
  const chatgpt = createChatGpt({ path, fetcher: async () => reply() });
  await assert.rejects(chatgpt.ask("a", question), { status: 503 });
  assert.ok(file.get("a"));
  reply = () => answer({ error: "invalid_grant" }, 400);
  await assert.rejects(chatgpt.ask("a", question), { status: 409 });
  assert.equal(file.get("a"), null);
});

test("plan limits, missing schema support and broken streams are handled", async (t) => {
  const path = temporaryFile(t);
  connectionFile(path).set("a", connection());
  let replies = [];
  const bodies = [];
  const chatgpt = createChatGpt({
    path,
    model: "chosen",
    fetcher: async (url, options) => {
      bodies.push(JSON.parse(options.body));
      return replies.shift();
    },
  });
  const failure = (code, status, param) =>
    answer({ error: { code, param } }, status);
  replies = [failure("subscription_sharing_usage_limit_exceeded", 429)];
  await assert.rejects(chatgpt.ask("a", question), /usage limit/);
  replies = [failure("subscription_sharing_user_not_eligible", 403)];
  await assert.rejects(chatgpt.ask("a", question), /Plus or Pro/);
  replies = [
    failure("subscription_sharing_unsupported_capability", 400, "text.format"),
    completed(),
  ];
  assert.equal(await chatgpt.ask("a", question), meal);
  assert.equal(bodies.at(-1).text, undefined);
  replies = [events({ type: "response.output_text.delta", delta: meal })];
  await assert.rejects(chatgpt.ask("a", question), { status: 503 });
  replies = [
    events({
      type: "response.failed",
      response: {
        error: { code: "subscription_sharing_usage_limit_exceeded" },
      },
    }),
  ];
  await assert.rejects(chatgpt.ask("a", question), { status: 429 });
});

test("estimates are checked, rounded and limited", async () => {
  assert.deepEqual(parseEstimate("```json\n" + meal + "\n```"), [
    {
      name: "Rice, cooked",
      grams: 180,
      per100: 130,
      protein: 2.7,
      carbs: 28.2,
      fat: null,
    },
  ]);
  assert.deepEqual(
    parseEstimate('{"items":[{"name":"x","grams":-1,"energy":5},{"grams":1}]}'),
    [],
  );
  assert.throws(() => parseEstimate("sorry"), { status: 503 });
  const estimate = createMealPhoto({
    chatgpt: { ask: async () => meal },
    perHour: 1,
  });
  await assert.rejects(estimate("a", { image: "https://example.test/x" }), {
    status: 400,
  });
  assert.equal((await estimate("a", { image })).items.length, 1);
  await assert.rejects(estimate("a", { image }), { status: 429 });
});

test("reviewed ingredients use the corrected values and skip excluded ones", () => {
  const values = {
    "use-0": "on",
    "name-0": " Rice ",
    "grams-0": "150",
    "energy-0": "130",
    "name-1": "Oil",
    "grams-1": "10",
    "energy-1": "884",
  };
  const items = [{ protein: 2.7, carbs: 28.2, fat: 0.3 }, {}];
  assert.deepEqual(reviewedIngredients(values, items), [
    {
      name: "Rice",
      grams: 150,
      per100: 130,
      protein: 2.7,
      carbs: 28.2,
      fat: 0.3,
    },
  ]);
  assert.throws(
    () => reviewedIngredients({ ...values, "energy-0": "" }, items),
    RangeError,
  );
  const view = (state, chatgpt) =>
    nutritionView({ ...newNutritionState(), adding: "lunch", ...state }, [], {
      chatgpt,
    });
  assert.doesNotMatch(view({}, null), /ChatGPT/);
  assert.match(view({}, { connected: false }), /Set up in Profile/);
  assert.match(view({}, { connected: true }), /data-meal-photo/);
  assert.match(
    view({ estimate: [{ name: "<b>", grams: 1, per100: 1 }] }, null),
    /value="&lt;b&gt;"/,
  );
});

test("signing in stores a verified connection and rejects foreign tokens", async (t) => {
  const path = temporaryFile(t);
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const keys = [{ ...publicKey.export({ format: "jwk" }), kid: "k" }];
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const sign = (claims) => {
    const content = `${encode({ alg: "RS256", kid: "k" })}.${encode(claims)}`;
    return `${content}.${createSign("RSA-SHA256").update(content).sign(privateKey, "base64url")}`;
  };
  let nonce;
  const claims = () => ({
    iss: issuer,
    aud: "oaiapp_9",
    sub: "person",
    email: "plan@example.test",
    exp: Date.now() / 1000 + 600,
    nonce,
  });
  await connect({
    account: "alex@zwei.test",
    path,
    log() {},
    async open(link) {
      const query = new URL(link).searchParams;
      nonce = query.get("nonce");
      const back = new URL(query.get("redirect_uri"));
      back.search = new URLSearchParams({
        code: "c",
        state: query.get("state"),
        client_id: "oaiapp_9",
      }).toString();
      await fetch(back);
    },
    fetcher: async (url) =>
      String(url).endsWith("jwks.json")
        ? answer({ keys })
        : answer({
            id_token: sign(claims()),
            access_token: "a",
            refresh_token: "r",
            expires_in: 3600,
            scope: planScope,
          }),
  });
  assert.equal(connectionFile(path).get("alex@zwei.test").subject, "person");
  const check = { keys, clientId: "oaiapp_9", nonce, now: Date.now() };
  assert.throws(() => verifyIdToken(sign({ ...claims(), aud: "x" }), check));
  assert.throws(() => verifyIdToken(sign(claims()), { ...check, nonce: "x" }));
  const [head, , signature] = sign(claims()).split(".");
  assert.throws(() =>
    verifyIdToken(
      `${head}.${encode({ ...claims(), sub: "y" })}.${signature}`,
      check,
    ),
  );
});

test("only the connected account can use and disconnect its plan", async (t) => {
  const origin = "http://127.0.0.1:4173";
  const path = temporaryFile(t);
  const mail = [];
  const requested = [];
  const server = createApp({
    dbPath: ":memory:",
    origin,
    sendMail: (message) => mail.unshift(message),
    chatgptFile: path,
    chatgptModel: "m",
    chatgptFetch: async (url) => {
      requested.push(String(url));
      if (url.endsWith("openid-configuration"))
        return answer({ revocation_endpoint: `${issuer}/revoke` });
      return url.endsWith("/responses") ? completed() : answer({});
    },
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
  connectionFile(path).set(testAccounts[0].email, connection());
  const signIn = async ({ email, password }) => {
    const headers = { "Content-Type": "application/json", Origin: origin };
    const login = await fetch(url + "/api/login", {
      method: "POST",
      headers,
      body: JSON.stringify({ email, password }),
    });
    headers.cookie = login.headers.get("set-cookie").split(";")[0];
    const dashboard = async () =>
      (await fetch(url + "/api/dashboard", { headers })).json();
    headers["X-ZWEI-Actor"] = (await dashboard()).me.id;
    return {
      dashboard,
      send: (route, body) =>
        fetch(url + "/api" + route, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        }),
    };
  };
  const [alex, sam] = await Promise.all(testAccounts.map(signIn));
  const home = await alex.dashboard();
  assert.deepEqual(home.chatgpt, {
    connected: true,
    email: "plan@example.test",
  });
  assert.doesNotMatch(JSON.stringify(home), /access-1|refresh-1/);
  assert.match(profile(home), /chatgpt-disconnect/);
  assert.equal((await sam.dashboard()).chatgpt.connected, false);
  assert.equal((await sam.send("/nutrition/photo", { image })).status, 409);
  const big = image + "A".repeat(400000);
  const photo = await alex.send("/nutrition/photo", { image: big });
  assert.equal((await photo.json()).items[0].grams, 180);
  const tooBig = image + "A".repeat(1500000);
  assert.equal(
    (await alex.send("/nutrition/photo", { image: tooBig })).status,
    400,
  );
  assert.deepEqual(await (await alex.send("/chatgpt/disconnect", {})).json(), {
    confirmed: true,
  });
  assert.ok(requested.includes(`${issuer}/revoke`));
  assert.equal((await alex.dashboard()).chatgpt.connected, false);
  assert.doesNotMatch(readFileSync(path, "utf8"), /refresh-1/);
});
