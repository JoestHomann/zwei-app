import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrateReactions, reactionStore } from "../server/reactions.mjs";
import { findEmojis, ownEmojis, withReaction } from "../web/reactions.mjs";
import { groups } from "../web/vendor/emojis.mjs";

// The table as earlier releases created it.
function earlierDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
CREATE TABLE pairs (id TEXT PRIMARY KEY);
CREATE TABLE users (id TEXT PRIMARY KEY);
CREATE TABLE workouts (id TEXT PRIMARY KEY, user_id TEXT, pair_id TEXT);
CREATE TABLE reactions (
  id TEXT PRIMARY KEY,
  pair_id TEXT NOT NULL REFERENCES pairs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_type TEXT NOT NULL,
  post_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('highfive','heart','reply')),
  text TEXT,
  created_at TEXT NOT NULL,
  CHECK((kind='reply') = (text IS NOT NULL))
) STRICT;
INSERT INTO pairs VALUES('p');
INSERT INTO users VALUES('a'),('b');
INSERT INTO workouts VALUES('w','a','p');
INSERT INTO reactions VALUES
  ('1','p','b','workout','w','highfive',NULL,'2026-12-01'),
  ('2','p','b','workout','w','heart',NULL,'2026-12-02'),
  ('3','p','b','workout','w','reply','Great','2026-12-03');
`);
  return db;
}

test("reactions of earlier releases stay, until another emoji replaces them", (t) => {
  const db = earlierDatabase();
  t.after(() => db.close());
  migrateReactions(db);
  migrateReactions(db);
  let count = 0;
  const run = (sql, ...values) => db.prepare(sql).run(...values);
  const store = reactionStore({
    query: (sql, ...values) => db.prepare(sql).all(...values),
    one: (sql, ...values) => db.prepare(sql).get(...values),
    run,
    createOnce(table, id, row) {
      const columns = Object.keys(row);
      run(
        `INSERT INTO ${table}(id,${columns}) VALUES(?${",?".repeat(columns.length)})`,
        "new" + count++,
        ...Object.values(row),
      );
    },
  });
  const shown = () => store.list("p").map((x) => x.emoji ?? x.text);
  assert.deepEqual(shown(), ["🙌", "❤️", "Great"]);

  const post = { postType: "workout", postId: "w" };
  // The partner heard about this post before, so a changed emoji is no news.
  assert.equal(store.add("b", "p", { ...post, emoji: "🔥" }), false);
  assert.deepEqual(shown(), ["Great", "🔥"]);
  // An earlier release reads the new reaction as a heart.
  assert.equal(store.list("p").at(-1).kind, "heart");
  store.add("b", "p", { ...post, emoji: null });
  assert.deepEqual(shown(), ["Great"]);

  // An app that is still open from before the update keeps working.
  assert.equal(
    store.add("b", "p", { ...post, kind: "highfive", on: true }),
    true,
  );
  assert.deepEqual(shown(), ["Great", "🙌"]);
  store.add("b", "p", { ...post, kind: "highfive", on: false });
  assert.deepEqual(shown(), ["Great"]);
  assert.throws(() =>
    store.add("b", "p", { ...post, kind: "angry", on: true }),
  );
});

test("a reaction appears on the device before the server has answered", () => {
  const d = {
    me: { id: "a" },
    reactions: [
      {
        ownerId: "a",
        postType: "meal",
        postId: "m",
        kind: "heart",
        emoji: "😂",
      },
      {
        ownerId: "a",
        postType: "meal",
        postId: "m",
        kind: "reply",
        text: "Yum",
      },
      {
        ownerId: "b",
        postType: "meal",
        postId: "m",
        kind: "heart",
        emoji: "🔥",
      },
    ],
  };
  const next = { ...d, reactions: withReaction(d, "meal|m", "❤️") };
  assert.deepEqual(ownEmojis(next, "meal|m"), ["❤️"]);
  assert.equal(next.reactions.length, 3);
  assert.equal(withReaction(d, "meal|m", null).length, 2);
});

test("emojis are found by name, keyword or the emoji itself", () => {
  const found = (query) =>
    findEmojis(groups, query).flatMap((x) => x.emojis.map(([emoji]) => emoji));
  assert.ok(found("").length > 1800);
  assert.ok(found("strong").includes("💪"));
  assert.ok(found("  Red Hea").includes("❤️"));
  assert.deepEqual(found("❤"), ["❤️"]);
  assert.deepEqual(found("qqqq"), []);
  // The server accepts everything that can be chosen.
  for (const emoji of found("")) assert.match(emoji, /^\p{RGI_Emoji}$/v);
});
