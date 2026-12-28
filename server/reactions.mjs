import { fail, text, validate } from "./validation.mjs";
import { now } from "./primitives.mjs";
import { addColumn } from "./schema.mjs";

// Answers to posts in the shared feed: one emoji per person and short replies.
export function migrateReactions(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS reactions (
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
CREATE INDEX IF NOT EXISTS reactions_post ON reactions(pair_id,post_type,post_id);
CREATE UNIQUE INDEX IF NOT EXISTS reactions_once ON reactions(user_id,post_type,post_id,kind) WHERE kind<>'reply';
`);
  // The kind is kept for earlier releases, which know only a heart and a High Five. Every
  // new reaction is a heart to them, and its emoji stands in this column.
  addColumn(db, "reactions", "emoji", "TEXT");
}

// Finds the owner of a post, but only while it is shared with the given pair.
const owners = {
  workout: "SELECT user_id FROM workouts WHERE id=? AND pair_id=?",
  // Belongs to both, so each of them can cheer for the other.
  together:
    "SELECT id AS user_id FROM together WHERE id=? AND pair_id=? AND (SELECT COUNT(*) FROM together_workouts WHERE together_id=together.id)=2",
  meal: "SELECT user_id FROM meal_posts WHERE id=? AND pair_id=?",
  goal: "SELECT user_id FROM goal_results WHERE user_id||':'||kind||':'||week=? AND pair_id=?",
  checkin: "SELECT user_id FROM checkins WHERE id=? AND pair_id=?",
  message: "SELECT user_id FROM encouragements WHERE id=? AND pair_id=?",
};
const heart = "❤️";
const highFive = "🙌";
const emoji = `CASE kind WHEN 'reply' THEN NULL WHEN 'highfive' THEN '${highFive}' ELSE COALESCE(emoji,'${heart}') END AS emoji`;
const fields = `id,user_id AS ownerId,post_type AS postType,post_id AS postId,kind,${emoji},text,created_at AS createdAt`;
// An app that was opened before the update still turns a heart or a High Five on or off.
const chosen = ({ kind, on, emoji }) =>
  kind === undefined
    ? emoji
    : on === true
      ? { heart, highfive: highFive }[kind]
      : on === false && ["heart", "highfive"].includes(kind)
        ? null
        : undefined;

export function reactionStore({ query, one, run, createOnce }) {
  return {
    list: (pairId) =>
      query(
        `SELECT ${fields} FROM (SELECT * FROM reactions WHERE pair_id=? ORDER BY created_at DESC,id LIMIT 1000) ORDER BY created_at,id`,
        pairId,
      ),
    exportOwn: (uid) =>
      query(
        `SELECT post_type AS postType,kind,${emoji},text,created_at AS createdAt FROM reactions WHERE user_id=? ORDER BY created_at`,
        uid,
      ),
    // Returns whether there is something new for the partner.
    add(uid, pairId, body) {
      validate(Object.hasOwn(owners, body.postType));
      const postId = text(body.postId, 120);
      const owner = one(owners[body.postType], postId, pairId)?.user_id;
      if (!owner) fail(404, "This post is no longer shared.");
      const post = {
        pair_id: pairId,
        user_id: uid,
        post_type: body.postType,
        post_id: postId,
      };
      if (body.kind === "reply") {
        return createOnce(
          "reactions",
          body.id,
          { ...post, kind: "reply", text: text(body.text, 280) },
          () => {
            const recent = one(
              "SELECT COUNT(*) AS n FROM reactions WHERE user_id=? AND kind='reply' AND created_at>=?",
              uid,
              new Date(Date.now() - 864e5).toISOString(),
            ).n;
            if (recent >= 200)
              fail(429, "You have sent many replies today. Try again later.");
            return { created_at: now() };
          },
        );
      }
      const emoji = chosen(body);
      validate(
        owner !== uid &&
          (emoji === null ||
            (typeof emoji === "string" && /^\p{RGI_Emoji}$/v.test(emoji))),
      );
      // A person has one reaction per post, so another emoji replaces it.
      const known = run(
        "DELETE FROM reactions WHERE user_id=? AND post_type=? AND post_id=? AND kind<>'reply'",
        uid,
        body.postType,
        postId,
      ).changes;
      if (emoji)
        createOnce("reactions", undefined, {
          ...post,
          kind: "heart",
          emoji,
          created_at: now(),
        });
      return Boolean(emoji) && !known;
    },
    remove(uid, reactionId) {
      if (
        !run(
          "DELETE FROM reactions WHERE id=? AND user_id=? AND kind='reply'",
          reactionId,
          uid,
        ).changes
      )
        fail(404, "Reply not found");
    },
    // Answers belong to a shared post. They end when it is removed or made private.
    forget(postType, postId) {
      run(
        "DELETE FROM reactions WHERE post_type=? AND post_id=?",
        postType,
        postId,
      );
    },
  };
}
