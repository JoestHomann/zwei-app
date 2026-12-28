import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../server/store.mjs";
import { sameActivity } from "../server/together.mjs";
import { activityCollection, activityPage } from "../web/activities.mjs";
import { feed, feedItems } from "../web/feed.mjs";
import { youTwo } from "../web/moments.mjs";
import { togetherQuestions, togetherRequests } from "../web/together.mjs";
import { workoutForm } from "../web/views.mjs";

const picture = (n) =>
  "data:image/jpeg;base64," +
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, n]).toString("base64");
const day = new Date().toISOString().slice(0, 10);
const refused = (work, status) => assert.throws(work, { status });
const run = (extra = {}) => ({
  kind: "Running",
  minutes: 40,
  date: day,
  shared: true,
  ...extra,
});

function person(store, name, news) {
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
    mine: () => view().workouts.filter((w) => w.ownerId === id),
    theirs: () => view().workouts.filter((w) => w.ownerId !== id),
    news: () => news.filter((x) => x.to === id).map((x) => x.text),
    photo: (photoId) => store.photo(id, photoId),
    export: () => store.exportOwn(id),
  };
}
function setup(t, filename = ":memory:") {
  const news = [];
  const store = openStore(filename, { onNews: (x) => news.push(x) });
  t.after(() => store.close());
  const [a, b] = ["Alex", "Sam"].map((name) => person(store, name, news));
  b.send("/pair/join", { code: a.send("/pair/invite").code });
  return { a, b, store };
}
const confirm = (who, workoutId, own) =>
  who.send("/together/" + workoutId, {
    accept: true,
    ...(own ? { workoutId: own } : {}),
  });
function joined(t) {
  const people = setup(t);
  people.a.send("/workouts", run({ together: true, note: "By the river" }));
  confirm(people.b, people.a.mine()[0].id);
  return people;
}

test("an activity counts for the partner only after confirming it", (t) => {
  const { a, b } = setup(t);
  b.send("/personal-goal", { minutes: 40, resultShared: true });
  a.send("/workouts", run({ together: true, kcal: 400, meters: 6000 }));
  const [asked] = a.mine();
  assert.equal(asked.together, "asked");
  assert.deepEqual(b.news(), ["Alex asks if you did an activity together."]);
  assert.equal(togetherRequests(b.view()).length, 1);
  assert.equal(togetherRequests(a.view()).length, 0);
  assert.deepEqual(b.mine(), []);
  assert.deepEqual(b.view().goalResults, []);
  // Nobody can confirm for somebody else.
  refused(() => confirm(a, asked.id), 404);

  confirm(b, asked.id);
  confirm(b, asked.id);
  assert.equal(b.mine().length, 1);
  assert.equal(b.view().goalResults.length, 1);
  const [mine] = b.mine();
  assert.equal(mine.minutes, 40);
  // Distance and calories belong to the person who recorded them.
  assert.equal(mine.meters, null);
  assert.equal(mine.kcal, null);
  assert.equal("kcal" in b.theirs()[0], false);
  assert.equal(mine.togetherId, a.mine()[0].togetherId);
  assert.ok(a.news().includes("Sam confirmed your activity together."));
});

test("a question can be declined or withdrawn, and is not asked again by ZWEI", (t) => {
  const { a, b } = setup(t);
  a.send("/workouts", run({ together: true }));
  b.send("/workouts", run({ shared: false }));
  const { id } = a.mine()[0];
  b.send("/together/" + id, { accept: false });
  assert.equal(a.mine()[0].together, null);
  assert.equal(a.mine()[0].shared, true);
  assert.deepEqual(b.view().togetherMatches, []);
  refused(() => confirm(b, id), 409);

  a.send(`/workouts/${id}/together`, { together: true });
  a.send(`/workouts/${id}/together`, { together: false });
  assert.deepEqual(togetherRequests(b.view()), []);
  a.send(`/workouts/${id}/together`, { together: true });
  a.send("/workouts/" + id, { shared: false });
  assert.equal(a.mine()[0].together, null);
  refused(() => confirm(b, id), 404);
  refused(
    () => a.send("/workouts", run({ shared: false, together: true })),
    400,
  );
  refused(() => b.send(`/workouts/${id}/together`, { together: true }), 404);
  refused(() => b.send(`/workouts/${id}/together`, { together: false }), 404);
});

test("two recordings of the same activity are combined without counting twice", (t) => {
  const { a, b } = setup(t);
  const recordedAt = new Date(Date.now() - 3600000).toISOString();
  a.send("/workouts", run({ recordedAt, note: "Sunny" }));
  b.send(
    "/workouts",
    run({
      recordedAt,
      minutes: 37,
      shared: false,
      note: "Tired",
      meters: 5000,
    }),
  );
  const [mine] = b.mine();
  // Only the owner of the private entry learns that both look alike.
  assert.deepEqual(a.view().togetherMatches, []);
  assert.deepEqual(b.view().togetherMatches, [
    { workoutId: mine.id, partnerWorkoutId: a.mine()[0].id },
  ]);
  const question = togetherQuestions(b.view());
  assert.match(question, /Did you do this together\?/);
  assert.match(question, /This also shares yours/);

  b.send(`/workouts/${mine.id}/together`, { together: true });
  assert.match(togetherQuestions(a.view()), /Combine with my Running, 40 min/);
  confirm(a, mine.id, a.mine()[0].id);
  assert.equal(a.mine().length, 1);
  assert.equal(b.mine().length, 1);
  assert.equal(b.mine()[0].minutes, 37);
  assert.equal(a.mine()[0].minutes, 40);
  assert.equal(b.mine()[0].meters, 5000);
  // Nothing either of them wrote is lost.
  assert.equal(a.mine()[0].note, "Tired\nSunny");
  assert.equal(b.mine()[0].note, "Tired\nSunny");
  assert.equal(togetherQuestions(a.view()) + togetherQuestions(b.view()), "");
});

test("saying it on both phones needs no further confirmation", (t) => {
  const { a, b } = setup(t);
  a.send("/workouts", run({ together: true }));
  b.send("/workouts", run({ together: true, minutes: 45 }));
  assert.equal(a.mine()[0].together, "joined");
  assert.equal(b.mine()[0].together, "joined");
  assert.equal(b.mine().length, 1);
});

test("entries match by type and time, or by day without a time", () => {
  const at = (hour, extra) => ({
    kind: "Running",
    minutes: 30,
    date: day,
    startedAt: `2026-12-20T${hour}:00:00.000Z`,
    ...extra,
  });
  assert.ok(sameActivity(at("10"), at("10", { date: "2026-12-21" })));
  assert.ok(sameActivity(at("10"), at("11")));
  assert.ok(!sameActivity(at("10"), at("15")));
  assert.ok(!sameActivity(at("10"), at("10", { kind: "Walking" })));
  assert.ok(sameActivity(at("10"), at("15", { startedAt: null })));
  assert.ok(
    !sameActivity(at("10"), { ...at("10"), startedAt: null, date: "x" }),
  );
});

test("notes that do not fit together stop combining and change nothing", (t) => {
  const { a, b } = setup(t);
  a.send("/workouts", run({ together: true, note: "a".repeat(200) }));
  b.send("/workouts", run({ kind: "Walking", note: "b".repeat(200) }));
  refused(() => confirm(b, a.mine()[0].id, b.mine()[0].id), 409);
  assert.equal(b.mine()[0].kind, "Walking");
  assert.equal(a.mine()[0].together, "asked");
});

test("both edit the common details, and everyone only the own values", (t) => {
  const { a, b } = joined(t);
  const [mine] = b.mine();
  const edit = (who, w, changes) =>
    who.send("/workouts/" + w.id, {
      kind: w.kind,
      minutes: w.minutes,
      date: w.date,
      note: w.note,
      ...changes,
      expected: {
        kind: w.kind,
        minutes: w.minutes,
        date: w.date,
        note: w.note,
        shared: true,
      },
    });
  edit(b, mine, { kind: "Walking", minutes: 50, note: "Slow and nice" });
  const [other] = a.mine();
  assert.equal(other.kind, "Walking");
  assert.equal(other.note, "Slow and nice");
  assert.equal(other.minutes, 40);
  // An edit that started before does not overwrite the note of the partner.
  refused(
    () => edit(a, { ...other, note: "By the river" }, { note: "Old" }),
    409,
  );
  refused(() => edit(a, mine, { minutes: 1 }), 404);
});

test("moving the date also moves the weekly goal of the partner", (t) => {
  const { a, b } = joined(t);
  b.send("/personal-goal", { minutes: 40, resultShared: true });
  assert.equal(b.view().goalResults.length, 1);
  const w = a.mine()[0];
  a.send("/workouts/" + w.id, {
    kind: w.kind,
    minutes: w.minutes,
    date: "2020-01-01",
    expected: { ...w },
  });
  assert.equal(b.view().goalResults.length, 0);
});

test("both add several photos and remove only their own", (t) => {
  const { a, b } = joined(t);
  const add = (who, n) =>
    who.send(`/workouts/${who.mine()[0].id}/photos`, { photo: picture(n) });
  add(a, 1);
  add(a, 2);
  add(b, 3);
  // Repeated after a lost response.
  add(a, 2);
  assert.equal(a.mine()[0].photoIds.length, 2);
  assert.deepEqual(b.theirs()[0].photoIds, a.mine()[0].photoIds);
  assert.ok(b.photo(a.mine()[0].photoIds[1]));
  const remove = (who, workoutId, photoId) =>
    who.send(`/workouts/${workoutId}/photos/${photoId}`, {}, "DELETE");
  const [first, second] = a.mine()[0].photoIds;
  refused(() => remove(b, a.mine()[0].id, first), 404);
  refused(() => remove(b, b.mine()[0].id, first), 404);
  remove(a, a.mine()[0].id, first);
  assert.deepEqual(a.mine()[0].photoIds, [second]);
  assert.equal(a.mine()[0].photoId, second);
  for (let n = 10; n < 19; n++) add(a, n);
  refused(() => add(a, 19), 409);
  a.send("/workouts/" + a.mine()[0].id, {}, "DELETE");
  refused(() => a.photo(second), 404);
});

test("deleting leaves the activity of the partner with its photos and answers", (t) => {
  const { a, b } = joined(t);
  b.send(`/workouts/${b.mine()[0].id}/photos`, { photo: picture(1) });
  const post = { postType: "together", postId: a.mine()[0].togetherId };
  a.send("/reactions", { ...post, emoji: "🎉" });
  b.send("/reactions", { ...post, emoji: "❤️" });
  a.send("/reactions", { ...post, kind: "reply", text: "So good" });
  a.send("/workouts/" + a.mine()[0].id, {}, "DELETE");
  assert.deepEqual(a.mine(), []);
  const [left] = b.mine();
  assert.equal(left.together, null);
  assert.equal(left.shared, true);
  assert.equal(left.photoIds.length, 1);
  assert.deepEqual(
    b.view().reactions.map((x) => [x.emoji ?? x.kind, x.postType, x.postId]),
    [
      ["🎉", "workout", left.id],
      ["reply", "workout", left.id],
    ],
  );
  refused(() => a.send("/reactions", { ...post, emoji: "❤️" }), 404);
});

test("separating and disconnecting keep both entries", (t) => {
  const { a, b } = joined(t);
  a.send(`/workouts/${a.mine()[0].id}/together`, { together: false });
  for (const who of [a, b]) {
    assert.equal(who.mine()[0].together, null);
    assert.deepEqual(who.view().togetherMatches, []);
  }
  a.send(`/workouts/${a.mine()[0].id}/together`, { together: true });
  confirm(b, a.mine()[0].id, b.mine()[0].id);
  assert.equal(a.export().workouts[0].together, true);
  a.send("/pair/disconnect");
  for (const who of [a, b]) {
    assert.equal(who.mine().length, 1);
    assert.equal(who.mine()[0].shared, false);
    assert.equal(who.mine()[0].together, null);
  }
});

test("the app shows one post, one entry in the collection and both people", (t) => {
  const { a, b } = joined(t);
  a.send(`/workouts/${a.mine()[0].id}/photos`, { photo: picture(1) });
  b.send(`/workouts/${b.mine()[0].id}/photos`, { photo: picture(2) });
  a.send("/workouts", run({ kind: "Swimming", date: "2020-01-01" }));
  const d = b.view();
  const items = feedItems(d);
  assert.deepEqual(items.map((x) => x.type).sort(), ["together", "workout"]);
  const html = feed(d, new Date(), { workoutForm });
  assert.match(html, /You and Alex/);
  assert.match(html, /2 photos of Running/);
  assert.match(
    html,
    /1 of 2 of Running, by You[\s\S]*2 of 2 of Running, by Alex/,
  );
  assert.match(html, /Delete for me/);
  // Each person's own tile shows the own photo.
  const tiles = youTwo(d);
  for (const w of [...a.mine(), ...b.mine()].filter((x) => x.photoId))
    assert.match(tiles, new RegExp(w.photoId));

  const page = activityPage(d, b.mine()[0].id, { workoutForm });
  assert.match(page, /You and Alex, together/);
  assert.match(page, /Both of you can change type, date and note/);
  const all = activityCollection(a.view());
  assert.match(all, /with Sam/);
  assert.match(all, /data-id="together"/);
  const list = activityCollection(a.view(), "together").split(
    'role="status"',
  )[1];
  assert.match(list, /Running/);
  assert.doesNotMatch(list, /Swimming/);
});

test("photos and activities of an older database survive the update", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-together-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "test.sqlite");
  const { a, b, store } = setup(t, file);
  a.send("/workouts", run());
  a.send(`/workouts/${a.mine()[0].id}/photos`, { photo: picture(1) });
  a.send("/encouragements", { text: "Lake", photo: picture(2) });
  const [before] = a.mine();
  const [sent] = a.view().encouragements;
  // Back to the tables of the release before.
  const db = new DatabaseSync(file);
  db.exec(`DROP TABLE together_workouts; DROP TABLE together; DROP TABLE together_dismissals;
    DROP TABLE workout_more_photos; DROP TABLE message_more_photos; DROP TABLE meal_more_photos; ALTER TABLE workouts DROP COLUMN started_at;`);
  db.close();
  const next = openStore(file);
  t.after(() => next.close());
  const view = next.dashboard(a.id);
  assert.deepEqual(view.workouts, [before]);
  assert.ok(next.photo(b.id, before.photoId));
  assert.deepEqual(view.encouragements, [sent]);
  assert.ok(next.photo(b.id, sent.photoId));
  assert.ok(store);
});
