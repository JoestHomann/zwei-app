import { activityDay, fail, number, text, validate } from "./validation.mjs";
import { now } from "./primitives.mjs";
import { parsePhoto } from "./photos.mjs";

// Meals someone has eaten. Cooking dates planned as a pair live in "meals".
export function migrateMealPosts(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS meal_posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pair_id TEXT REFERENCES pairs(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  energy REAL,
  protein REAL,
  carbs REAL,
  fat REAL,
  items TEXT NOT NULL,
  photo_id TEXT REFERENCES photos(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS meal_posts_owner ON meal_posts(user_id,date);
CREATE INDEX IF NOT EXISTS meal_posts_pair ON meal_posts(pair_id,date);
CREATE INDEX IF NOT EXISTS meal_posts_photo ON meal_posts(photo_id);
`);
}

const total = (value, max) =>
  value === undefined || value === null
    ? null
    : Math.round(number(value, 0, max, false) * 10) / 10;

function parseItems(value = []) {
  validate(Array.isArray(value) && value.length <= 100);
  return JSON.stringify(
    value.map((item) => {
      validate(item && typeof item === "object");
      return {
        name: text(item.name, 100),
        grams: number(item.grams, 0, 10000, false),
      };
    }),
  );
}

const fields =
  "id,user_id AS ownerId,title,date,energy,protein,carbs,fat,items,photo_id AS photoId,created_at AS createdAt,pair_id IS NOT NULL AS shared";
const present = (row) => ({
  ...row,
  items: JSON.parse(row.items),
  shared: Boolean(row.shared),
});

export function mealPostStore({ query, one, run, createOnce, photos }) {
  return {
    list(uid, pairId) {
      const own = query(
        `SELECT ${fields} FROM meal_posts WHERE user_id=? ORDER BY date DESC,created_at DESC,id LIMIT 100`,
        uid,
      );
      const partner = pairId
        ? query(
            `SELECT ${fields} FROM meal_posts WHERE pair_id=? AND user_id<>? ORDER BY date DESC,created_at DESC,id LIMIT 100`,
            pairId,
            uid,
          )
        : [];
      return [...own, ...partner].map(present);
    },
    all: (uid) =>
      query(
        `SELECT ${fields} FROM meal_posts WHERE user_id=? ORDER BY date DESC,created_at DESC,id`,
        uid,
      )
        .map(present)
        .map(({ ownerId, ...post }) => post),
    add(uid, pairId, body) {
      const photo = parsePhoto(body.photo);
      createOnce(
        "meal_posts",
        body.id,
        {
          user_id: uid,
          pair_id: pairId,
          title: text(body.title, 100),
          date: activityDay(body.date),
          energy: total(body.energy, 50000),
          protein: total(body.protein, 10000),
          carbs: total(body.carbs, 10000),
          fat: total(body.fat, 10000),
          items: parseItems(body.items),
        },
        () => ({
          photo_id: photo && photos.add(uid, photo),
          created_at: now(),
        }),
      );
    },
    share(uid, postId, pairId) {
      if (
        !run(
          "UPDATE meal_posts SET pair_id=? WHERE id=? AND user_id=?",
          pairId,
          postId,
          uid,
        ).changes
      )
        fail(404, "Meal not found");
    },
    remove(uid, postId) {
      const post = one(
        "SELECT photo_id FROM meal_posts WHERE id=? AND user_id=?",
        postId,
        uid,
      );
      if (!post) fail(404, "Meal not found");
      run("DELETE FROM meal_posts WHERE id=?", postId);
      if (post.photo_id) photos.remove(uid, post.photo_id);
    },
  };
}
