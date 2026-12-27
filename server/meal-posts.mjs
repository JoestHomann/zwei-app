import { activityDay, fail, number, text, validate } from "./validation.mjs";
import { now } from "./primitives.mjs";
import { parsePhoto } from "./photos.mjs";
import { addColumn } from "./schema.mjs";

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
CREATE TABLE IF NOT EXISTS nutrition_goals (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  energy INTEGER CHECK(energy BETWEEN 1 AND 20000),
  protein INTEGER CHECK(protein BETWEEN 1 AND 1000)
) STRICT;
`);
  // Whether the partner also sees the calories and nutrients of a shared meal.
  addColumn(
    db,
    "meal_posts",
    "values_shared",
    "INTEGER NOT NULL DEFAULT 1 CHECK(values_shared IN (0,1))",
  );
}

const total = (value, max) =>
  value === undefined || value === null
    ? null
    : Math.round(number(value, 0, max, false) * 10) / 10;

const nutrients = ["protein", "carbs", "fat"];
const per100 = (value) =>
  value === undefined || value === null ? null : number(value, 0, 100, false);
function parseItems(value = []) {
  validate(Array.isArray(value) && value.length <= 100);
  return JSON.stringify(
    value.map((item) => {
      validate(item && typeof item === "object");
      return {
        name: text(item.name, 100),
        grams: number(item.grams, 0, 10000, false),
        // Values per 100 g let a meal be repeated with other amounts.
        ...(item.per100 === undefined
          ? {}
          : {
              per100: number(item.per100, 0, 900, false),
              ...Object.fromEntries(
                nutrients.map((key) => [key, per100(item[key])]),
              ),
            }),
      };
    }),
  );
}

const fields =
  "id,user_id AS ownerId,title,date,energy,protein,carbs,fat,items,photo_id AS photoId,created_at AS createdAt,pair_id IS NOT NULL AS shared,values_shared AS valuesShared";
const present = (row) => ({
  ...row,
  items: JSON.parse(row.items),
  shared: Boolean(row.shared),
  valuesShared: Boolean(row.valuesShared),
});
// A partner receives what the owner decided to share, and nothing to derive the rest.
const forPartner = ({ valuesShared, ...post }) => ({
  ...post,
  ...(valuesShared
    ? {}
    : { energy: null, protein: null, carbs: null, fat: null }),
  items: post.items.map(({ name, grams }) =>
    valuesShared ? { name, grams } : { name },
  ),
});
const details = (body) => ({
  title: text(body.title, 100),
  date: activityDay(body.date),
  energy: total(body.energy, 50000),
  protein: total(body.protein, 10000),
  carbs: total(body.carbs, 10000),
  fat: total(body.fat, 10000),
  items: parseItems(body.items),
  values_shared: Number(choice(body.valuesShared)),
});
const choice = (value = true) => {
  validate(typeof value === "boolean");
  return value;
};
const goal = (value, max) => (value === null ? null : number(value, 1, max));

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
      return [...own.map(present), ...partner.map(present).map(forPartner)];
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
      return createOnce(
        "meal_posts",
        body.id,
        {
          user_id: uid,
          pair_id: pairId,
          ...details(body),
        },
        () => ({
          photo_id: photo && photos.add(uid, photo),
          created_at: now(),
        }),
      );
    },
    // Corrects an own meal. Its photo stays unless a new one or null is sent.
    edit(uid, postId, body) {
      const current = one(
        "SELECT photo_id FROM meal_posts WHERE id=? AND user_id=?",
        postId,
        uid,
      );
      if (!current) fail(404, "Meal not found");
      const values = details(body);
      run(
        `UPDATE meal_posts SET ${Object.keys(values)
          .map((key) => key + "=?")
          .join(",")} WHERE id=?`,
        ...Object.values(values),
        postId,
      );
      if (body.photo === undefined) return;
      const photo = parsePhoto(body.photo);
      if (current.photo_id) photos.remove(uid, current.photo_id);
      run(
        "UPDATE meal_posts SET photo_id=? WHERE id=?",
        photo && photos.add(uid, photo),
        postId,
      );
    },
    goal: (uid) =>
      one(
        "SELECT energy,protein FROM nutrition_goals WHERE user_id=?",
        uid,
      ) ?? {
        energy: null,
        protein: null,
      },
    setGoal: (uid, { energy, protein }) =>
      run(
        `INSERT INTO nutrition_goals VALUES(?,?,?)
         ON CONFLICT(user_id) DO UPDATE SET energy=excluded.energy,protein=excluded.protein`,
        uid,
        goal(energy, 20000),
        goal(protein, 1000),
      ),
    share(uid, postId, pairId) {
      const current = one(
        "SELECT pair_id FROM meal_posts WHERE id=? AND user_id=?",
        postId,
        uid,
      );
      if (!current) fail(404, "Meal not found");
      run("UPDATE meal_posts SET pair_id=? WHERE id=?", pairId, postId);
      return current.pair_id !== pairId;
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
