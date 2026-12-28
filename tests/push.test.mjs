import { test } from "node:test";
import assert from "node:assert/strict";
import { createECDH, createPublicKey, randomBytes, verify } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../server/store.mjs";
import {
  createPush,
  encrypt,
  parseSubscription,
  pushKeys,
  vapid,
} from "../server/push.mjs";

const day = new Date().toISOString().slice(0, 10);
const device = (endpoint) => {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    endpoint,
    keys: {
      p256dh: ecdh.getPublicKey("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  };
};
const apple = "https://web.push.apple.com/";

test("messages are encrypted as in the example of RFC 8291", () => {
  const body = encrypt(
    "When I grow up, I want to be a watermelon",
    {
      p256dh:
        "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
      auth: "BTBZMqHH6r4Tts7J_aSIgg",
    },
    {
      privateKey: Buffer.from(
        "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
        "base64url",
      ),
      salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"),
    },
  );
  assert.equal(
    body.toString("base64url"),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

test("the server key stays in a protected file and signs each request", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-push-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "keys", "push.json");
  const keys = pushKeys(path);
  assert.deepEqual(pushKeys(path), keys);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.equal(
    JSON.parse(readFileSync(path, "utf8")).publicKey,
    keys.publicKey,
  );

  const header = vapid(keys, apple + "abc", "https://zwei.example");
  const [, content, signature] = /^vapid t=(.+)\.([\w-]+), k=/.exec(header);
  const claims = JSON.parse(Buffer.from(content.split(".")[1], "base64url"));
  assert.equal(claims.aud, "https://web.push.apple.com");
  assert.equal(claims.sub, "https://zwei.example");
  assert.ok(claims.exp - Date.now() / 1000 <= 24 * 3600);
  const point = Buffer.from(keys.publicKey, "base64url");
  const key = createPublicKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33).toString("base64url"),
    },
  });
  assert.ok(
    verify(
      "sha256",
      Buffer.from(content),
      { key, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    ),
  );
});

test("only push services of known browsers are ever contacted", () => {
  for (const endpoint of [
    apple + "abc",
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://db5p.notify.windows.com/w/?token=abc",
  ])
    assert.equal(parseSubscription(device(endpoint)).endpoint, endpoint);
  for (const endpoint of [
    "http://web.push.apple.com/abc",
    "https://web.push.apple.com:8443/abc",
    "https://user@web.push.apple.com/abc",
    "https://web.push.apple.com.example.test/abc",
    "https://127.0.0.1/abc",
    "https://evil.test/web.push.apple.com",
    "https://a.b.notify.windows.com.test/",
    apple + "x".repeat(1000),
    "nonsense",
  ])
    assert.throws(() => parseSubscription(device(endpoint)), { status: 400 });
  const invalid = device(apple);
  invalid.keys.p256dh = Buffer.alloc(65, 4).toString("base64url");
  assert.throws(() => parseSubscription(invalid), { status: 400 });
  assert.throws(() => parseSubscription({ endpoint: apple }), { status: 400 });
});

function setup(t) {
  const news = [];
  const store = openStore(":memory:", { onNews: (item) => news.push(item) });
  t.after(() => store.close());
  const person = (name) => {
    const account = {
      name,
      email: `${name}@example.invalid`,
      password: "test-password-123",
    };
    const link = store.register(account);
    store.verifyEmail({ token: link.token, password: account.password });
    const { token } = store.login(account);
    const id = store.authenticate(token);
    return {
      id,
      token,
      account,
      view: () => store.dashboard(id),
      send: (path, body = {}) =>
        store.mutate(
          id,
          id,
          store.dashboard(id).pair?.id ?? "none",
          "/api" + path,
          "POST",
          body,
        ),
    };
  };
  const [a, b] = [person("Lena"), person("Tom")];
  b.send("/pair/join", { code: a.send("/pair/invite").code });
  news.length = 0;
  return { store, news, a, b };
}

test("the partner hears about shared things only, without private details", (t) => {
  const { news, a, b } = setup(t);
  const heard = () => news.splice(0).map((x) => [x.to, x.category, x.text]);
  const workout = { kind: "Running", minutes: 47, date: day, shared: false };
  a.send("/workouts", workout);
  a.send("/weights", { kg: 81, date: day });
  assert.deepEqual(heard(), []);
  a.send("/workouts/" + a.view().workouts[0].id, { shared: true });
  assert.deepEqual(heard(), [[b.id, "posts", "Lena shared an activity."]]);
  const retry = { ...workout, id: "a".repeat(32), shared: true };
  a.send("/workouts", retry);
  a.send("/workouts", retry);
  assert.equal(heard().length, 1);
  a.send("/personal-goal", { minutes: 90, shared: false, resultShared: true });
  assert.deepEqual(heard(), [[b.id, "posts", "Lena reached the weekly goal."]]);
  a.send("/encouragements", { text: "My secret" });
  b.send("/encouragements", { text: "High Five! 🙌" });
  assert.deepEqual(heard(), [
    [b.id, "messages", "Lena sent you a message."],
    [a.id, "messages", "Tom sent you a High Five 🙌"],
  ]);
  b.send("/encouragements", { text: "Thinking of you 👋" });
  b.send("/encouragements", {
    text: "Private words",
    photo: "data:image/jpeg;base64,/9j/4AAQ",
  });
  assert.deepEqual(heard(), [
    [a.id, "messages", "Tom is thinking of you 👋"],
    [a.id, "posts", "Tom shared a photo."],
  ]);
  const cheer = {
    postType: "workout",
    postId: retry.id,
    emoji: "❤️",
  };
  b.send("/reactions", cheer);
  b.send("/reactions", cheer);
  b.send("/reactions", { ...cheer, emoji: "🔥" });
  b.send("/reactions", { ...cheer, emoji: null });
  assert.deepEqual(heard(), [[a.id, "messages", "Tom reacted to your post."]]);
  a.send("/dates", {
    title: "Private title",
    minutes: 30,
    date: new Date(Date.now() + 864e5).toISOString(),
  });
  const [date] = b.view().dates;
  b.send("/dates/" + date.id, {
    action: "accept",
    expectedDate: date.date,
    expectedRevision: date.scheduleRevision,
  });
  assert.deepEqual(heard(), [
    [b.id, "plans", "Lena suggested a workout date."],
    [a.id, "plans", "Tom accepted your workout date."],
  ]);
});

test("a device is registered per session and limited per account", (t) => {
  const { store, a, b } = setup(t);
  const count = (person) => store.push.devices(person.id, "posts").length;
  const phone = device(apple + "phone");
  store.push.subscribe(a.id, a.token, phone);
  store.push.subscribe(a.id, a.token, phone);
  assert.equal(count(a), 1);
  // Another account on the same phone takes the device over.
  store.push.subscribe(b.id, b.token, phone);
  assert.deepEqual([count(a), count(b)], [0, 1]);
  store.push.unsubscribe(a.id, phone.endpoint);
  assert.equal(count(b), 1);
  store.logout(b.token);
  assert.equal(count(b), 0);

  for (let i = 0; i < 8; i++)
    store.push.subscribe(a.id, a.token, device(apple + i));
  assert.equal(count(a), 5);
  a.send("/push/preferences", { posts: false, messages: true, plans: true });
  assert.equal(count(a), 0);
  assert.equal(store.push.devices(a.id, "plans").length, 5);
  assert.throws(() => a.send("/push/preferences", { posts: true }), {
    status: 400,
  });
  const reset = store.requestRecovery({ email: a.account.email });
  store.resetPassword({
    token: reset.token,
    password: "another-password-1",
    passwordConfirmation: "another-password-1",
  });
  assert.equal(store.push.devices(a.id, "plans").length, 0);
});

test("delivery drops expired devices and never throws", async (t) => {
  const { store, a } = setup(t);
  const requests = [];
  const answers = { gone: 410, busy: 500 };
  const push = createPush({
    keys: pushKeys(
      join(mkdtempSync(join(tmpdir(), "zwei-push-send-")), "push.json"),
    ),
    subject: "https://zwei.example",
    limit: 2,
    fetcher: async (url, options) => {
      requests.push({ url, options });
      const name = url.split("/").at(-1);
      if (name === "down") throw new Error("offline");
      return new Response(null, { status: answers[name] ?? 201 });
    },
  });
  for (const name of ["ok", "gone", "busy", "down"])
    store.push.subscribe(a.id, a.token, device(apple + name));
  t.mock.method(console, "error", () => {});
  const news = { to: a.id, category: "posts", tab: "today", text: "Hidden" };
  await push.send(store.push, news);
  assert.equal(requests.length, 4);
  assert.equal(requests[0].options.redirect, "error");
  assert.doesNotMatch(String(requests[0].options.body), /Hidden/);
  assert.equal(store.push.devices(a.id, "posts").length, 3);
  await push.send(store.push, news);
  assert.equal(requests.length, 4);
  await push.send(store.push, { ...news, text: "Second" });
  await push.send(store.push, { ...news, text: "Over the limit" });
  assert.equal(requests.length, 7);
});
