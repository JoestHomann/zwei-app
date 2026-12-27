import { test } from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.mjs";
import { estimateKcal, weekOf } from "../server/goals.mjs";
import { feed, feedItems, reportedGoals } from "../web/feed.mjs";
import { localDay, weekStart } from "../web/domain.mjs";
import {
  mealNutrition,
  newNutritionState,
  nutritionView,
} from "../web/nutrition.mjs";
import { today } from "../web/views.mjs";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const photo = "data:image/jpeg;base64," + jpeg.toString("base64");
const day = new Date().toISOString().slice(0, 10);

function person(store, name) {
  const account = {
    name,
    email: `${name}@example.invalid`,
    password: "test-password-123",
  };
  const { token } = store.register(account);
  store.verifyEmail({ token, password: account.password });
  const id = store.authenticate(store.login(account).token);
  const view = () => store.dashboard(id);
  return {
    id,
    view,
    send: (path, body = {}, verb = "POST") =>
      store.mutate(
        id,
        id,
        view().pair?.id ?? "none",
        "/api" + path,
        verb,
        body,
      ),
    photo: (photoId) => store.photo(id, photoId),
    export: () => store.exportOwn(id),
  };
}
function connect(a, b) {
  b.send("/pair/join", { code: a.send("/pair/invite").code });
}
function setup(t) {
  const store = openStore(":memory:");
  t.after(() => store.close());
  const [a, b, c] = ["A", "B", "C"].map((name) => person(store, name));
  connect(a, b);
  return { a, b, c };
}
const meal = (extra = {}) => ({
  title: "Rice bowl",
  date: day,
  shared: true,
  energy: 612.34,
  protein: 38,
  carbs: 70,
  fat: null,
  items: [{ name: "Rice", grams: 200 }],
  photo,
  ...extra,
});
const refused = (work, status) => assert.throws(work, { status });

test("a shared meal and its photo reach only the current partner", (t) => {
  const { a, b, c } = setup(t);
  a.send("/meal-posts", meal());
  const [post] = b.view().mealPosts;
  assert.equal(post.ownerId, a.id);
  assert.equal(post.energy, 612.3);
  assert.deepEqual(post.items, [{ name: "Rice", grams: 200 }]);
  assert.deepEqual(Buffer.from(b.photo(post.photoId)), jpeg);
  assert.deepEqual(c.view().mealPosts, []);
  refused(() => c.photo(post.photoId), 404);
  refused(() => b.send("/meal-posts/" + post.id, { shared: false }), 404);
  refused(() => b.send("/meal-posts/" + post.id, {}, "DELETE"), 404);

  a.send("/meal-posts/" + post.id, { shared: false });
  assert.deepEqual(b.view().mealPosts, []);
  refused(() => b.photo(post.photoId), 404);
  assert.ok(a.photo(post.photoId));

  a.send("/meal-posts/" + post.id, { shared: true });
  a.send("/pair/disconnect");
  refused(() => b.photo(post.photoId), 404);
  connect(a, c);
  assert.deepEqual(c.view().mealPosts, []);
  refused(() => c.photo(post.photoId), 404);
  assert.equal(a.export().mealPosts[0].title, "Rice bowl");

  a.send("/meal-posts/" + post.id, {}, "DELETE");
  refused(() => a.photo(post.photoId), 404);
});

test("a private meal stays private and a repeated save creates one entry", (t) => {
  const { a, b } = setup(t);
  const id = "a".repeat(32);
  a.send("/meal-posts", meal({ id, shared: false }));
  a.send("/meal-posts", meal({ id, shared: false }));
  assert.equal(a.view().mealPosts.length, 1);
  assert.deepEqual(b.view().mealPosts, []);
  refused(() => b.photo(a.view().mealPosts[0].photoId), 404);
  refused(() => a.send("/meal-posts", meal({ id, title: "Other" })), 409);
});

test("an activity photo follows its activity", (t) => {
  const { a, b, c } = setup(t);
  a.send("/workouts", { kind: "Run", minutes: 30, date: day, shared: false });
  const { id } = a.view().workouts[0];
  const path = `/workouts/${id}/photo`;
  const photoId = () => a.view().workouts[0].photoId;
  assert.equal(photoId(), null);
  a.send(path, { photo });
  const first = photoId();
  assert.deepEqual(Buffer.from(a.photo(first)), jpeg);
  refused(() => b.photo(first), 404);
  a.send("/workouts/" + id, { shared: true });
  assert.equal(b.view().workouts[0].photoId, first);
  assert.ok(b.photo(first));
  refused(() => c.photo(first), 404);
  refused(() => b.send(path, { photo: null }), 404);
  refused(() => a.send(path, {}), 400);
  refused(() => a.send(path, { photo: "https://example.test/x.jpg" }), 400);
  assert.equal(a.export().workouts[0].photoId, first);

  a.send(path, { photo });
  refused(() => a.photo(first), 404);
  a.send(path, { photo: null });
  assert.equal(photoId(), null);

  a.send(path, { photo });
  const last = photoId();
  a.send("/pair/disconnect");
  refused(() => b.photo(last), 404);
  refused(() => b.send("/workouts/" + id, {}, "DELETE"), 404);
  a.send("/workouts/" + id, {}, "DELETE");
  refused(() => a.photo(last), 404);
});
test("invalid meals and photos are refused", (t) => {
  const { a, c } = setup(t);
  const png =
    "data:image/jpeg;base64," + Buffer.from("PNG!").toString("base64");
  for (const extra of [
    { photo: "https://example.test/x.jpg" },
    { photo: png },
    { photo: photo + "A".repeat(1500000) },
    { title: " " },
    { energy: -1 },
    { shared: undefined },
    { items: [{ name: "Rice" }] },
  ])
    refused(() => a.send("/meal-posts", meal(extra)), 400);
  refused(() => c.send("/meal-posts", meal()), 409);
  assert.deepEqual(a.view().mealPosts, []);
});

const workout = (extra) => ({
  kind: "Running",
  minutes: 60,
  date: day,
  shared: false,
  ...extra,
});

test("a partner learns that a goal was reached without any private value", (t) => {
  const { a, b } = setup(t);
  a.send("/weights", { kg: 80, date: day });
  a.send("/exercise-goal", { kcal: 500, shared: true });
  a.send("/personal-goal", { minutes: 60, shared: false, resultShared: true });
  assert.deepEqual(b.view().pair.partner.reportedGoals, [
    "activity",
    "exercise",
  ]);
  assert.deepEqual(b.view().goalResults, []);

  a.send("/workouts", workout());
  assert.equal(a.view().workouts[0].kcal, 520);
  assert.equal(a.view().workouts[0].kcalEstimated, true);
  const seen = b.view();
  assert.deepEqual(
    seen.goalResults.map((x) => [x.ownerId, x.kind, x.week]),
    [
      [a.id, "activity", weekOf(day)],
      [a.id, "exercise", weekOf(day)],
    ],
  );
  assert.deepEqual(seen.workouts, []);
  assert.doesNotMatch(JSON.stringify(seen), /520|kcal":500|"target"/);

  // A shared activity does not carry its calories either.
  a.send("/workouts/" + a.view().workouts[0].id, { shared: true });
  assert.equal("kcal" in b.view().workouts[0], false);
});

test("results follow corrections, goal changes and the sharing choice", (t) => {
  const { a, b, c } = setup(t);
  const goal = (body) => a.send("/personal-goal", { shared: false, ...body });
  goal({ minutes: 50 });
  a.send("/workouts", workout());
  assert.equal(a.view().goalResults.length, 1);
  assert.deepEqual(b.view().goalResults, []);
  assert.deepEqual(b.view().pair.partner.reportedGoals, []);
  goal({ minutes: 50, resultShared: true });
  assert.equal(b.view().goalResults.length, 1);
  goal({ minutes: 90 });
  assert.deepEqual(a.view().goalResults, []);
  assert.equal(a.view().me.activityResultShared, true);
  goal({ minutes: 30 });
  assert.equal(b.view().goalResults.length, 1);

  const { id } = a.view().workouts[0];
  const edit = (minutes, expected) =>
    a.send("/workouts/" + id, {
      kind: "Running",
      minutes,
      date: day,
      expected: {
        kind: "Running",
        minutes: expected,
        date: day,
        shared: false,
      },
    });
  edit(10, 60);
  assert.deepEqual(a.view().goalResults, []);
  edit(60, 10);
  assert.equal(b.view().goalResults.length, 1);
  a.send("/workouts/" + id, {}, "DELETE");
  assert.deepEqual(b.view().goalResults, []);

  a.send("/workouts", workout());
  a.send("/pair/disconnect");
  connect(a, c);
  assert.deepEqual(c.view().goalResults, []);
  assert.deepEqual(c.view().pair.partner.reportedGoals, []);
  assert.equal(a.view().me.activityResultShared, false);
});

test("old entries do not announce goals and entered calories win", (t) => {
  const { a } = setup(t);
  a.send("/exercise-goal", { kcal: 300, shared: false });
  const old = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
  a.send("/workouts", workout({ date: old, kcal: 900 }));
  a.send("/workouts", workout());
  assert.deepEqual(a.view().goalResults, []);
  assert.equal(a.view().workouts[0].kcal, null);
  // The first weight makes the estimate possible afterwards.
  a.send("/weights", { kg: 60, date: day });
  assert.equal(a.view().workouts[0].kcal, 390);
  assert.equal(a.view().goalResults.length, 1);
  const { id } = a.view().workouts[0];
  const expected = { kind: "Running", minutes: 60, date: day, shared: false };
  const edit = { kind: "Running", minutes: 60, date: day };
  a.send("/workouts/" + id, {
    ...edit,
    kcal: 310,
    expected: { ...expected, kcal: null },
  });
  assert.equal(a.view().workouts[0].kcal, 310);
  assert.equal(a.view().workouts[0].kcalEstimated, false);
  refused(
    () =>
      a.send("/workouts/" + id, {
        ...edit,
        kcal: 5,
        expected: { ...expected, kcal: null },
      }),
    409,
  );
  assert.equal(a.export().workouts.find((w) => w.id === id).kcal, 310);
  assert.equal(estimateKcal("Other", 60, 80), null);
  assert.equal(estimateKcal("Walking", 30, 80), 112);
  assert.equal(weekOf("2026-12-27"), "2026-12-21");
  assert.equal(weekOf("2026-12-21"), "2026-12-21");
});

test("nutrients are only totalled when every ingredient has them", () => {
  const rice = { grams: 200, per100: 130, protein: 2.5, carbs: 28, fat: 0.5 };
  assert.deepEqual(mealNutrition([rice, { ...rice, fat: null }]), {
    energy: 520,
    protein: 10,
    carbs: 112,
    fat: null,
  });
});

const now = localDay();
const data = {
  me: { id: "a", name: "Alex" },
  pair: {
    id: "p",
    partner: { id: "b", name: "Sam", reportedGoals: ["activity", "exercise"] },
  },
  workouts: [
    { id: "w1", ownerId: "a", kind: "Secret", minutes: 5, date: now },
    {
      id: "w2",
      ownerId: "b",
      kind: "Yoga",
      minutes: 20,
      date: now,
      shared: true,
    },
  ],
  mealPosts: [
    {
      id: "m",
      ownerId: "b",
      title: "<i>Soup</i>",
      date: now,
      shared: true,
      energy: 420,
      protein: 12,
      carbs: null,
      fat: 9,
      items: [{ name: "<b>", grams: 5 }],
      photoId: "x",
      createdAt: new Date().toISOString(),
    },
  ],
  goalResults: [
    {
      ownerId: "b",
      kind: "activity",
      week: localDay(weekStart()),
      date: now,
      reachedAt: "",
      shared: true,
    },
  ],
  weights: [],
  dates: [],
  meals: [],
  checkins: [],
  encouragements: [],
};

test("the feed shows shared meals, goals and activities as posts", () => {
  assert.deepEqual(
    feedItems(data).map((x) => x.type),
    ["meal", "goal", "workout"],
  );
  const html = feed(data, 10);
  assert.match(html, /data-photo="x"[^>]*alt="Photo of &lt;i&gt;Soup/);
  assert.match(html, /420 <small>kcal/);
  assert.match(html, /Protein[\s\S]*Fat/);
  assert.doesNotMatch(html, /Secret|<b>|Carbs/);
  assert.match(reportedGoals(data), /activity goal[\s\S]*✓ Reached/);
  assert.match(reportedGoals(data), /calorie goal[\s\S]*On the way/);
  assert.match(today(data), /&lt;i&gt;Soup/);
  assert.match(
    feed({ ...data, workouts: [], mealPosts: [], goalResults: [] }),
    /Nothing shared yet/,
  );
});

test("saving a meal offers sharing as an explicit choice", () => {
  const state = newNutritionState();
  const partner = { name: "<Sam>" };
  const paired = nutritionView(state, [], { partner });
  assert.match(paired, /value="share">Share with &lt;Sam&gt;/);
  assert.match(paired, /value="private">Save only for me/);
  assert.doesNotMatch(nutritionView(state), /value="share"/);
});

test("the feed separates today from earlier posts across time zones", () => {
  const now = new Date();
  const zone = "Pacific/Kiritimati";
  const partnerDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
  }).format(now);
  const post = (date, createdAt) => ({
    ...data,
    pair: { ...data.pair, partner: { ...data.pair.partner, timeZone: zone } },
    mealPosts: [],
    goalResults: [],
    workouts: [
      { ownerId: "b", kind: "Walk", minutes: 5, date, createdAt, shared: true },
    ],
  });
  const current = post(partnerDay, now.toISOString());
  assert.equal(feedItems(current)[0].date, localDay(now));
  assert.doesNotMatch(feed(current), /Earlier posts|Nothing shared/);
  const old = feed(post("2020-01-01", "2020-01-01T10:00:00.000Z"));
  assert.match(old, /Nothing shared yet today[\s\S]*Earlier posts \(1\)/);
});
