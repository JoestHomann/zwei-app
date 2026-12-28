import { test } from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.mjs";
import { acceptedPhotos } from "../server/photos.mjs";
import { album, photoPicker } from "../web/photos.mjs";
import { estimateKcal, weekOf } from "../server/goals.mjs";
import { avatar, feed, feedItems, weekReview } from "../web/feed.mjs";
import { youTwo } from "../web/moments.mjs";
import { cropSquare } from "../web/picture.mjs";
import { localDay, weekStart } from "../web/domain.mjs";
import {
  dayTotal,
  mealFrom,
  mealNutrition,
  newNutritionState,
  nutritionView,
  repeatedMeal,
} from "../web/nutrition.mjs";
import { profile, today } from "../web/views.mjs";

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
  const path = `/workouts/${id}/photos`;
  const remove = (who, photoId) => who.send(`${path}/${photoId}`, {}, "DELETE");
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
  refused(() => b.send(path, { photo }), 404);
  refused(() => remove(b, first), 404);
  refused(() => a.send(path, {}), 400);
  refused(() => a.send(path, { photo: "https://example.test/x.jpg" }), 400);
  assert.deepEqual(a.export().workouts[0].photoIds, [first]);

  remove(a, first);
  refused(() => a.photo(first), 404);
  assert.equal(photoId(), null);

  a.send(path, { photo });
  const last = photoId();
  a.send("/pair/disconnect");
  refused(() => b.photo(last), 404);
  refused(() => b.send("/workouts/" + id, {}, "DELETE"), 404);
  a.send("/workouts/" + id, {}, "DELETE");
  refused(() => a.photo(last), 404);
});
test("a profile picture is visible to the current partner only", (t) => {
  const { a, b, c } = setup(t);
  const path = "/profile/photo";
  assert.equal(a.view().me.photoId, null);
  assert.equal(b.view().pair.partner.photoId, null);
  a.send(path, { photo });
  const first = a.view().me.photoId;
  assert.equal(b.view().pair.partner.photoId, first);
  assert.equal(b.view().me.photoId, null);
  assert.deepEqual(Buffer.from(b.photo(first)), jpeg);
  refused(() => c.photo(first), 404);
  refused(() => a.send(path, {}), 400);
  refused(() => a.send(path, { photo: "https://example.test/x.jpg" }), 400);
  assert.equal(a.export().me.photoId, first);

  // A new picture replaces the old one. The partner cannot remove it.
  a.send(path, { photo });
  const second = a.view().me.photoId;
  refused(() => a.photo(first), 404);
  b.send(path, { photo: null });
  assert.ok(b.photo(second));

  a.send("/pair/disconnect");
  refused(() => b.photo(second), 404);
  assert.ok(a.photo(second));
  connect(a, c);
  assert.ok(c.photo(second));

  a.send(path, { photo: null });
  assert.equal(c.view().pair.partner.photoId, null);
  refused(() => a.photo(second), 404);

  a.send(path, { photo });
  const last = a.view().me.photoId;
  a.send("/account/delete", { password: "test-password-123" });
  refused(() => c.photo(last), 404);
});

test("people are shown with their picture or initial", (t) => {
  assert.match(avatar({ name: "sam", photoId: null }), />S<\/span>/);
  assert.match(
    avatar({ name: "<b>", photoId: '"x' }),
    />&lt;<img data-photo="&quot;x" alt="">/,
  );
  const { a, b } = setup(t);
  a.send("/profile/photo", { photo });
  a.send("/encouragements", { text: "Hello" });
  const { photoId } = a.view().me;
  for (const html of [feed(b.view()), youTwo(b.view()), profile(b.view())])
    assert.ok(html.includes(`data-photo="${photoId}"`));
  assert.match(profile(a.view()), /data-action="remove-profile-photo"/);
  assert.doesNotMatch(profile(b.view()), /remove-profile-photo/);
});

test("the crop of a profile picture stays inside the photo", () => {
  const image = { width: 1200, height: 1600 };
  assert.deepEqual(cropSquare(image, { x: 600, y: 800, zoom: 1 }), {
    x: 600,
    y: 800,
    zoom: 1,
    side: 1200,
  });
  assert.deepEqual(cropSquare(image, { x: -50, y: 5000, zoom: 2 }), {
    x: 300,
    y: 1300,
    zoom: 2,
    side: 600,
  });
  assert.equal(cropSquare(image, { x: 0, y: 0, zoom: 0.2 }).zoom, 1);
  assert.equal(cropSquare(image, { x: 0, y: 0, zoom: 99 }).zoom, 4);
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
  a.send("/personal-goal", { minutes: 60, shared: false, resultShared: true });
  assert.equal(b.view().pair.partner.reportsGoal, true);
  assert.deepEqual(b.view().goalResults, []);

  a.send("/workouts", workout());
  assert.equal(a.view().workouts[0].kcal, 520);
  assert.equal(a.view().workouts[0].kcalEstimated, true);
  const seen = b.view();
  assert.deepEqual(
    seen.goalResults.map((x) => [x.ownerId, x.kind, x.week]),
    [[a.id, "activity", weekOf(day)]],
  );
  assert.deepEqual(seen.workouts, []);
  assert.doesNotMatch(JSON.stringify(seen), /"kcal"|"target"/);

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
  assert.equal(b.view().pair.partner.reportsGoal, false);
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
  assert.equal(c.view().pair.partner.reportsGoal, false);
  assert.equal(a.view().me.activityResultShared, false);
});

test("old entries do not announce goals and entered calories win", (t) => {
  const { a } = setup(t);
  a.send("/personal-goal", { minutes: 60, shared: false });
  const old = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
  a.send("/workouts", workout({ date: old, kcal: 900 }));
  assert.deepEqual(a.view().goalResults, []);
  a.send("/workouts", workout());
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
    partner: { id: "b", name: "Sam", reportsGoal: true },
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
  const html = feed(data);
  assert.match(html, /data-photo="x"[^>]*alt="Photo of &lt;i&gt;Soup/);
  assert.match(html, /420 <small>kcal/);
  assert.match(html, /Protein[\s\S]*Fat/);
  assert.doesNotMatch(html, /Secret|<b>|Carbs/);
  assert.match(today(data), /&lt;i&gt;Soup/);
  assert.match(
    feed({ ...data, workouts: [], mealPosts: [], goalResults: [] }),
    /Nothing shared yet/,
  );
});

test("saving a meal offers sharing as an explicit choice", () => {
  const state = { ...newNutritionState(), adding: "lunch" };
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

const seriesDates = (first, count) =>
  Array.from({ length: count }, (_, i) =>
    new Date(first + i * 7 * 864e5).toISOString(),
  );
const answer = (date, action, extra = {}) => [
  "/dates/" + date.id,
  {
    action,
    expectedDate: date.date,
    expectedRevision: date.scheduleRevision,
    ...extra,
  },
];

test("reactions and replies need a post that is shared with the pair", (t) => {
  const { a, b, c } = setup(t);
  a.send("/workouts", workout());
  const { id } = a.view().workouts[0];
  const post = { postType: "workout", postId: id };
  const cheer = { ...post, emoji: "😂" };
  refused(() => b.send("/reactions", cheer), 404);
  a.send("/workouts/" + id, { shared: true });
  refused(() => c.send("/reactions", cheer), 409);
  refused(() => a.send("/reactions", cheer), 400);
  refused(() => b.send("/reactions", { ...cheer, emoji: "haha" }), 400);
  refused(() => b.send("/reactions", { ...cheer, emoji: "😂😂" }), 400);
  refused(() => b.send("/reactions", post), 400);
  refused(() => b.send("/reactions", { ...cheer, postType: "weight" }), 400);

  b.send("/reactions", cheer);
  b.send("/reactions", cheer);
  assert.deepEqual(
    a.view().reactions.map((x) => [x.ownerId, x.postId, x.emoji]),
    [[b.id, id, "😂"]],
  );
  // Another emoji replaces the first one.
  b.send("/reactions", { ...cheer, emoji: "👩‍❤️‍👨" });
  assert.deepEqual(
    a.view().reactions.map((x) => x.emoji),
    ["👩‍❤️‍👨"],
  );
  assert.equal(b.export().reactions[0].emoji, "👩‍❤️‍👨");
  b.send("/reactions", { ...cheer, emoji: null });
  assert.deepEqual(a.view().reactions, []);

  const reply = { ...post, kind: "reply", text: "Great!", id: "b".repeat(32) };
  b.send("/reactions", reply);
  b.send("/reactions", reply);
  assert.equal(a.view().reactions.length, 1);
  refused(() => a.send("/reactions/" + reply.id, {}, "DELETE"), 404);
  assert.equal(b.export().reactions[0].text, "Great!");
  assert.deepEqual(a.export().reactions, []);

  // Making the post private ends the conversation about it.
  a.send("/workouts/" + id, { shared: false });
  assert.deepEqual(a.view().reactions, []);
  refused(() => b.send("/reactions", reply), 404);
});

test("goals, check-ins and messages can be answered, and replies removed", (t) => {
  const { a, b } = setup(t);
  a.send("/personal-goal", { minutes: 60, shared: false, resultShared: true });
  a.send("/workouts", workout());
  a.send("/checkins", { mood: "support", date: day });
  a.send("/encouragements", { text: "Miss you" });
  const seen = b.view();
  assert.ok(seen.checkins[0].createdAt);
  for (const [postType, postId] of [
    ["goal", [a.id, "activity", weekOf(day)].join(":")],
    ["checkin", seen.checkins[0].id],
    ["message", seen.encouragements[0].id],
  ])
    b.send("/reactions", { postType, postId, emoji: "❤️" });
  assert.equal(a.view().reactions.length, 3);
  b.send("/reactions", {
    postType: "message",
    postId: seen.encouragements[0].id,
    kind: "reply",
    text: "Me too",
  });
  const own = b.view().reactions.find((x) => x.kind === "reply");
  b.send("/reactions/" + own.id, {}, "DELETE");
  assert.equal(b.view().reactions.length, 3);
  b.send("/pair/disconnect");
  assert.deepEqual(b.view().reactions, []);
});

test("a weekly date is accepted once and can be cancelled as a whole", (t) => {
  const { a, b } = setup(t);
  const [date, ...repeats] = seriesDates(Date.now() + 864e5, 4);
  const plan = { title: "Run", minutes: 30, date };
  refused(() => a.send("/dates", { ...plan, repeats: [date] }), 400);
  refused(
    () =>
      a.send("/dates", { ...plan, repeats: seriesDates(Date.now() + 2e9, 12) }),
    400,
  );
  a.send("/dates", { ...plan, repeats });
  const open = () => b.view().dates.map(({ status }) => status);
  assert.equal(new Set(b.view().dates.map((x) => x.seriesId)).size, 1);
  b.send(...answer(b.view().dates[0], "accept", { series: true }));
  assert.deepEqual(open(), Array(4).fill("accepted"));
  a.send(...answer(a.view().dates[0], "cancel"));
  assert.equal(open().filter((x) => x === "cancelled").length, 1);
  const next = a.view().dates.find((x) => x.status === "accepted");
  a.send(...answer(next, "cancel", { series: true }));
  assert.deepEqual(open(), Array(4).fill("cancelled"));
});

test("an activity completes its date, but not long before it starts", (t) => {
  const { a, b } = setup(t);
  const propose = (inMinutes) => {
    a.send("/dates", {
      title: "Walk",
      minutes: 30,
      date: new Date(Date.now() + inMinutes * 60000).toISOString(),
    });
    const date = b.view().dates.find((x) => x.status === "proposed");
    b.send(...answer(date, "accept"));
    return date;
  };
  const early = propose(120);
  refused(() => a.send(...answer(early, "complete")), 409);
  // The recording is kept, even if its date cannot be completed.
  a.send("/workouts", workout({ dateId: early.id }));
  assert.equal(a.view().workouts.length, 1);
  const status = (id) => b.view().dates.find((x) => x.id === id);
  assert.deepEqual(status(early.id).completedBy, []);
  const due = propose(5);
  a.send("/workouts", workout({ dateId: due.id }));
  assert.deepEqual(status(due.id).completedBy, [a.id]);
  assert.equal(b.view().workouts.length, 0);
  b.send("/workouts", workout({ dateId: due.id, shared: true }));
  assert.equal(status(due.id).status, "completed");
});

test("a note and a distance can be added without a recording", (t) => {
  const { a, b } = setup(t);
  a.send(
    "/workouts",
    workout({ shared: true, note: " Rainy ", meters: 5200, minutes: 35 }),
  );
  const [seen] = b.view().workouts;
  assert.deepEqual([seen.note, seen.meters], ["Rainy", 5200]);
  refused(() => a.send("/workouts", workout({ meters: -1 })), 400);
  refused(() => a.send("/workouts", workout({ note: "x".repeat(281) })), 400);
  const edit = {
    kind: "Running",
    minutes: 35,
    date: day,
    note: "",
    meters: null,
    expected: { kind: "Running", minutes: 35, date: day, shared: true },
  };
  a.send("/workouts/" + seen.id, edit);
  assert.deepEqual(
    [b.view().workouts[0].note, b.view().workouts[0].meters],
    [null, null],
  );
});

test("Today keeps posts since yesterday evening and answers them in place", () => {
  const now = new Date(2026, 11, 28, 8);
  const at = (hour) => new Date(2026, 11, 27, hour).toISOString();
  const run = (id, hour) => ({
    id,
    ownerId: "b",
    kind: id,
    minutes: 30,
    date: "2026-12-27",
    createdAt: at(hour),
    shared: true,
  });
  const morning = {
    ...data,
    mealPosts: [],
    goalResults: [],
    workouts: [run("Evening run", 20), run("Noon walk", 12)],
    checkins: [
      {
        id: "c1",
        ownerId: "b",
        mood: "support",
        date: "2026-12-27",
        createdAt: at(22),
      },
    ],
    encouragements: [
      { id: "e1", ownerId: "a", text: "<b>Hi</b>", date: at(21) },
    ],
    reactions: [
      {
        id: "r1",
        ownerId: "a",
        postType: "workout",
        postId: "Evening run",
        kind: "highfive",
        emoji: "🙌",
      },
      {
        id: "r2",
        ownerId: "b",
        postType: "message",
        postId: "e1",
        kind: "reply",
        text: "<Hello>",
      },
    ],
  };
  const [current, earlier] = feed(morning, now).split("<summary>Earlier");
  assert.match(current, /I need some support today[\s\S]*&lt;b&gt;Hi/);
  assert.match(current, /Evening run/);
  assert.doesNotMatch(current, /Noon walk/);
  assert.match(earlier, /Noon walk/);
  assert.match(
    current,
    /data-post="workout\|Evening run" tabindex="-1" data-reactable[\s\S]*data-id="workout\|Evening run"[^>]*aria-label="Your reaction: 🙌/,
  );
  assert.match(current, /&lt;Hello&gt;/);
  // Nobody reacts to their own message, but both can reply to it.
  assert.doesNotMatch(current, /data-id="message\|e1" aria-haspopup/);
  assert.doesNotMatch(current, /data-post="message\|e1"[^>]*data-reactable/);
  assert.match(current, /data-key="message\|e1"/);

  const review = weekReview(morning, now);
  assert.match(review, /Your week together[\s\S]*>60</);
  assert.equal(weekReview(morning, new Date(2026, 11, 29, 8)), "");
});

test("both reached goals become one success of the team", () => {
  const week = localDay(weekStart());
  const result = (ownerId, reachedAt) => ({
    ownerId,
    kind: "activity",
    week,
    date: now,
    reachedAt,
    shared: true,
  });
  const both = {
    ...data,
    goalResults: [
      result("a", new Date().toISOString()),
      result("b", new Date().toISOString()),
    ],
  };
  assert.match(feed(both), /You both reached your weekly goal/);
  assert.doesNotMatch(feed(data), /You both reached/);
});

test("a photo message is visible to the pair only and ends with the message", (t) => {
  const { a, b, c } = setup(t);
  const moment = { id: "f".repeat(32), text: "", photo };
  a.send("/encouragements", moment);
  a.send("/encouragements", moment);
  refused(() => a.send("/encouragements", { text: "" }), 400);
  refused(
    () => a.send("/encouragements", { text: "", photo: "data:text/html,x" }),
    400,
  );
  const { encouragements } = b.view();
  assert.equal(encouragements.length, 1);
  const { photoId } = encouragements[0];
  assert.deepEqual(Buffer.from(b.photo(photoId)), jpeg);
  refused(() => c.photo(photoId), 404);
  assert.equal(a.export().encouragements[0].photoId, photoId);

  b.send("/reactions", {
    postType: "message",
    postId: moment.id,
    emoji: "❤️",
  });
  refused(() => b.send("/encouragements/" + moment.id, {}, "DELETE"), 404);
  a.send("/encouragements/" + moment.id, {}, "DELETE");
  assert.deepEqual(a.view().encouragements, []);
  assert.deepEqual(a.view().reactions, []);
  refused(() => a.photo(photoId), 404);

  a.send("/encouragements", { ...moment, id: "e".repeat(32) });
  const kept = a.view().encouragements[0].photoId;
  b.send("/pair/disconnect");
  refused(() => a.photo(kept), 404);
});

// Different images, because their order and identity matter.
const picture = (n) =>
  "data:image/jpeg;base64," +
  Buffer.concat([jpeg, Buffer.from([n])]).toString("base64");
const numbers = (who, { photoIds }) =>
  photoIds.map((id) => Buffer.from(who.photo(id)).at(-1));

test("a message carries several photos in order, for the pair only", (t) => {
  const { a, b, c } = setup(t);
  const photos = [1, 2, 3, 4, 5].map(picture);
  const moment = { id: "f".repeat(32), text: "", photos };
  a.send("/encouragements", moment);
  a.send("/encouragements", moment);
  const { encouragements } = b.view();
  assert.equal(encouragements.length, 1);
  const [seen] = encouragements;
  assert.deepEqual(numbers(b, seen), [1, 2, 3, 4, 5]);
  assert.equal(seen.photoId, seen.photoIds[0]);
  assert.equal("morePhotoIds" in seen, false);
  assert.deepEqual(a.export().encouragements[0].photoIds, seen.photoIds);
  for (const id of seen.photoIds) refused(() => c.photo(id), 404);

  const send = (list) => a.send("/encouragements", { text: "", photos: list });
  refused(() => send([]), 400);
  refused(() => send(picture(1)), 400);
  refused(() => send([picture(1), null]), 400);
  refused(() => send([picture(1), seen.photoIds[0]]), 400);
  refused(() => send(Array(11).fill(picture(1))), 400);
  assert.equal(b.view().encouragements.length, 1);

  a.send("/encouragements/" + moment.id, {}, "DELETE");
  for (const id of seen.photoIds) refused(() => a.photo(id), 404);
  send(photos);
  const kept = a.view().encouragements[0].photoIds;
  b.send("/pair/disconnect");
  for (const id of kept) refused(() => a.photo(id), 404);
});

test("a meal keeps, gains and loses single photos", (t) => {
  const { a, b, c } = setup(t);
  const { photo: _, shared, ...values } = meal();
  a.send("/meal-posts", { ...values, shared, photos: [1, 2, 3].map(picture) });
  const seen = () => b.view().mealPosts[0];
  const path = "/meal-posts/" + seen().id;
  const [first, second, third] = seen().photoIds;
  assert.deepEqual(numbers(b, seen()), [1, 2, 3]);
  refused(() => c.photo(second), 404);

  // Without photos in the request, all of them stay.
  a.send(path, values);
  assert.deepEqual(seen().photoIds, [first, second, third]);
  a.send(path, { ...values, photos: [first, third, picture(4)] });
  assert.deepEqual(numbers(b, seen()), [1, 3, 4]);
  refused(() => a.photo(second), 404);
  // The next photo becomes the large one.
  a.send(path, { ...values, photos: seen().photoIds.slice(1) });
  assert.deepEqual(numbers(b, seen()), [3, 4]);
  assert.equal(seen().photoId, seen().photoIds[0]);
  refused(() => a.photo(first), 404);
  // A photo of another entry cannot be taken over.
  refused(() => a.send(path, { ...values, photos: [second] }), 400);
  assert.deepEqual(numbers(b, seen()), [3, 4]);

  const last = seen().photoIds;
  a.send(path, { shared: false });
  for (const id of last) refused(() => b.photo(id), 404);
  a.send(path, { ...values, photos: [] });
  assert.deepEqual(a.view().mealPosts[0].photoIds, []);
  for (const id of last) refused(() => a.photo(id), 404);
  a.send(path, { ...values, photos: [5, 6].map(picture) });
  const { photoIds } = a.view().mealPosts[0];
  assert.deepEqual(numbers(a, { photoIds }), [5, 6]);
  a.send(path, {}, "DELETE");
  for (const id of photoIds) refused(() => a.photo(id), 404);
});

test("one photo is large, three are small and the rest is counted", () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}` }));
  const shown = (n) => album(ids(n), "<Lunch>");
  assert.equal(shown(0), "");
  assert.match(shown(1), /alt="Photo of &lt;Lunch&gt;"/);
  assert.doesNotMatch(shown(1), /role="group"/);
  for (const [n, count] of [
    [2, 2],
    [4, 4],
    [8, 4],
  ]) {
    assert.match(shown(n), new RegExp(`data-count="${count}"`));
    assert.equal(shown(n).match(/<img/g).length, count);
    assert.equal(/album-more/.test(shown(n)), n > 4);
  }
  assert.match(shown(8), /\+4</);
  // Every photo is known to the full view, also those behind the number.
  assert.match(shown(8), /p7/);
  const options = { input: "data-x", remove: "x" };
  const images = (n) => Array(n).fill("data:image/jpeg;base64,/9j/");
  assert.match(photoPicker(images(9), options), /type="file"/);
  assert.doesNotMatch(photoPicker(images(10), options), /type="file"/);
});

test("own messages can be corrected and moods removed, but not the partner's", (t) => {
  const { a, b } = setup(t);
  a.send("/encouragements", { text: "Good mornin" });
  a.send("/checkins", { mood: "good", date: day });
  const [sent] = b.view().encouragements;
  const [mood] = b.view().checkins;
  const path = "/encouragements/" + sent.id;
  assert.equal(sent.editedAt, null);
  refused(() => b.send(path, { text: "Changed" }), 404);
  refused(() => a.send(path, { text: " " }), 400);
  a.send(path, { text: "Good mornin" });
  assert.equal(b.view().encouragements[0].editedAt, null);
  a.send(path, { text: "Good morning" });
  const [edited] = b.view().encouragements;
  assert.equal(edited.text, "Good morning");
  assert.ok(edited.editedAt);
  assert.equal(edited.date, sent.date);

  // Only a photo can stand without words.
  const id = "c".repeat(32);
  a.send("/encouragements", { id, text: "Lake", photo });
  a.send("/encouragements/" + id, { text: "" });
  assert.equal(b.view().encouragements.find((x) => x.id === id).text, "");

  const heart = { postType: "checkin", postId: mood.id };
  b.send("/reactions", { ...heart, emoji: "❤️" });
  refused(() => b.send("/checkins/" + mood.id, {}, "DELETE"), 404);
  a.send("/checkins/" + mood.id, {}, "DELETE");
  assert.deepEqual(b.view().checkins, []);
  assert.deepEqual(b.view().reactions, []);
});

test("only own posts have a menu, with the actions that fit them", () => {
  const at = new Date().toISOString();
  const workout = (ownerId) => ({
    id: "w" + ownerId,
    ownerId,
    kind: "Walk",
    minutes: 5,
    date: now,
    createdAt: at,
    shared: true,
  });
  const post = (html, key) =>
    html.split("<article").find((x) => x.includes(`data-post="${key}"`));
  const posts = {
    ...data,
    mealPosts: [],
    goalResults: [],
    workouts: [workout("a"), workout("b")],
    encouragements: [
      { id: "m1", ownerId: "a", text: "Hello", date: at, editedAt: at },
      { id: "m2", ownerId: "a", text: "Thinking of you 👋", date: at },
    ],
  };
  const html = feed(posts);
  assert.match(
    post(html, "workout|wa"),
    /edit-workout[\s\S]*data-workout-photo[\s\S]*unshare-workout[\s\S]*delete-workout/,
  );
  assert.doesNotMatch(post(html, "workout|wb"), /post-menu/);
  assert.match(
    post(html, "message|m1"),
    /edit-message[\s\S]*Edited|Edited[\s\S]*edit-message/,
  );
  assert.doesNotMatch(post(html, "message|m2"), /edit-message/);
  assert.match(post(html, "message|m2"), /delete-message/);
  assert.doesNotMatch(feed({ ...posts, pair: null }), /unshare-workout/);
  assert.match(
    today(posts, { editingId: "wa" }),
    /data-form="workout-edit"[\s\S]*cancel-post-edit/,
  );
});

test("the top of Today shows the latest moment and mood of both", () => {
  const at = new Date().toISOString();
  const message = (ownerId, text, extra) => ({
    id: ownerId + text,
    ownerId,
    text,
    date: at,
    ...extra,
  });
  const quiet = { ...data, workouts: [], mealPosts: [], goalResults: [] };
  const [partner, me] = youTwo(quiet).split("</li>");
  assert.match(partner, /Nothing yet today[\s\S]*data-action="nudge"/);
  assert.match(me, /Nothing yet today[\s\S]*data-action="share-open"/);

  // A nudge is a gesture and does not count as something shared.
  const nudged = youTwo({
    ...quiet,
    encouragements: [message("a", "Thinking of you 👋")],
  });
  assert.match(nudged, /You sent a nudge/);
  assert.doesNotMatch(nudged, /data-action="(nudge|show-post)"/);

  const [shared] = youTwo({
    ...quiet,
    checkins: [
      { id: "m", ownerId: "b", mood: "good", date: now, createdAt: at },
    ],
    encouragements: [message("b", "<b>Lake</b>", { photoId: "p1" })],
  }).split("</li>");
  assert.match(shared, /data-photo="p1"/);
  assert.match(shared, /&lt;b&gt;Lake[\s\S]*I&#39;m feeling good/);
  assert.doesNotMatch(shared, /<b>|nudge/);

  // A later message does not cover the meal.
  const [meal] = youTwo({
    ...quiet,
    mealPosts: data.mealPosts,
    encouragements: [message("b", "Good night")],
  }).split("</li>");
  assert.match(meal, /data-photo="x"/);
  assert.doesNotMatch(meal, /Good night/);
});

test("without a partner Today is a private diary", () => {
  const solo = { ...data, pair: null };
  assert.match(today(solo), /Secret/);
  assert.doesNotMatch(
    today(solo),
    /data-action="(react|nudge|share-open)"|Reply/,
  );
});

test("a meal can be shared without its values, corrected and repeated", (t) => {
  const { a, b } = setup(t);
  const items = [
    {
      name: "Rice",
      grams: 200,
      per100: 130,
      protein: 2.7,
      carbs: 28,
      fat: 0.3,
    },
  ];
  a.send("/meal-posts", meal({ items, valuesShared: false }));
  const [own] = a.view().mealPosts;
  assert.equal(own.energy, 612.3);
  assert.deepEqual(own.items, [{ id: "i0", ...items[0] }]);
  const [seen] = b.view().mealPosts;
  assert.deepEqual(
    [seen.energy, seen.protein, seen.carbs, seen.items],
    [null, null, null, [{ name: "Rice" }]],
  );
  assert.equal("valuesShared" in seen, false);

  const path = "/meal-posts/" + own.id;
  const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const {
    photo: _,
    shared,
    ...values
  } = meal({
    title: "Big bowl",
    date: yesterday,
    items,
  });
  refused(() => b.send(path, values), 404);
  a.send(path, values);
  const [changed] = b.view().mealPosts;
  assert.deepEqual([changed.title, changed.date], ["Big bowl", yesterday]);
  // Values per 100 g stay with the owner.
  assert.deepEqual(changed.items, [{ name: "Rice", grams: 200 }]);
  assert.ok(b.photo(changed.photoId));
  a.send(path, { ...values, photo });
  refused(() => a.photo(changed.photoId), 404);
  a.send(path, { ...values, photo: null });
  assert.equal(a.view().mealPosts[0].photoId, null);
  refused(() => a.send(path, { ...values, valuesShared: "no" }), 400);

  assert.equal(mealFrom(own).editing, own.id);
  const again = repeatedMeal(own);
  assert.deepEqual(again.items, items);
  const older = repeatedMeal({ ...own, items: [{ name: "Rice", grams: 200 }] });
  assert.equal(older.energy, 612.3);
  assert.equal(older.items.length, 1);
});

test("photos are accepted wherever a meal or activity can have one", () => {
  for (const path of ["meal-posts", "meal-posts/a1", "workouts/a1/photos"])
    assert.ok(acceptedPhotos("/api/" + path) > 0, path);
  for (const path of ["workouts", "meals/a1", "meal-posts/a1/b2"])
    assert.equal(acceptedPhotos("/api/" + path), 0, path);
});

test("the daily goal is private and the day adds up known values", (t) => {
  const { a, b } = setup(t);
  assert.deepEqual(
    { ...a.view().nutritionGoal },
    { energy: null, protein: null, carbs: null, fat: null },
  );
  a.send("/nutrition-goal", { energy: 2000, protein: 120, fat: 70 });
  assert.deepEqual(
    { ...a.view().nutritionGoal },
    { energy: 2000, protein: 120, carbs: null, fat: 70 },
  );
  assert.deepEqual(
    { ...a.export().nutritionGoal },
    { energy: 2000, protein: 120, carbs: null, fat: 70 },
  );
  assert.deepEqual(
    { ...b.view().nutritionGoal },
    { energy: null, protein: null, carbs: null, fat: null },
  );
  refused(() => a.send("/nutrition-goal", { energy: 0, protein: null }), 400);
  refused(() => a.send("/nutrition-goal", { energy: 2000 }), 400);

  const posts = [
    { date: now, energy: 500, protein: 30, carbs: null, fat: null },
    { date: now, energy: null, protein: null, carbs: null, fat: null },
    { date: "2020-01-01", energy: 900, protein: 1, carbs: 1, fat: 1 },
  ];
  assert.deepEqual(dayTotal(posts, now), {
    meals: 2,
    unknown: 1,
    energy: 500,
    protein: 30,
    carbs: null,
    fat: null,
  });
  const page = nutritionView(newNutritionState(), [], {
    posts: posts.map((post, i) => ({
      ...post,
      id: "m" + i,
      title: "Meal",
      items: [],
    })),
    goal: { energy: 2000, protein: 120 },
  });
  assert.match(page, /1,500 <small>kcal left/);
  assert.match(page, /500 eaten · goal 2,000/);
  assert.match(page, /30<\/span> <small>\/ 120 g/);
  assert.match(page, /1 meal has no energy value/);
  assert.match(page, /data-action="nutrition-again"/);
});
