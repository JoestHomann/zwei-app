import {
  activityDay,
  fail,
  number,
  submissionId,
  text,
  validate,
} from "./validation.mjs";
import { now } from "./primitives.mjs";
import {
  morePhotoIds,
  parsePhoto,
  parsePhotos,
  withPhotoIds,
} from "./photos.mjs";
import { addColumn } from "./schema.mjs";
import {
  diaryLimit,
  hasValues,
  isPlain,
  mealNutrition,
  slots,
} from "../web/diary.mjs";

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
  // The part of the day. Meals saved before the diary existed have none.
  addColumn(
    db,
    "meal_posts",
    "slot",
    "TEXT CHECK(slot IN ('breakfast','lunch','dinner','snack'))",
  );
  for (const key of ["carbs", "fat"])
    addColumn(
      db,
      "nutrition_goals",
      key,
      `INTEGER CHECK(${key} BETWEEN 1 AND 2000)`,
    );
}

const total = (value, max) =>
  value === undefined || value === null
    ? null
    : Math.round(number(value, 0, max, false) * 10) / 10;

const nutrients = ["protein", "carbs", "fat"];
const maxItems = 100;
const per100 = (value) =>
  value === undefined || value === null ? null : number(value, 0, 100, false);
function itemId(value) {
  validate(
    typeof value === "string" && /^([0-9a-f]{32}|i\d{1,3})$/.test(value),
  );
  return value;
}
function parseItems(value = []) {
  validate(Array.isArray(value) && value.length <= maxItems);
  const items = value.map((item, i) => {
    validate(item && typeof item === "object");
    return {
      id: item.id === undefined ? `i${i}` : itemId(item.id),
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
  });
  validate(new Set(items.map((item) => item.id)).size === items.length);
  return items;
}
export const parseSlot = (value) => {
  validate(typeof value === "string" && Object.hasOwn(slots, value));
  return value;
};
// The stored columns of a meal whose values follow from its foods.
function fromItems(items) {
  const values = mealNutrition(items);
  return {
    energy: total(values.energy, 50000),
    protein: total(values.protein, 10000),
    carbs: total(values.carbs, 10000),
    fat: total(values.fat, 10000),
    items: JSON.stringify(items),
  };
}

// The stored columns of any meal. Its values follow from the foods when all are known.
export function mealContent(body) {
  const items = parseItems(body.items);
  if (hasValues(items)) return fromItems(items);
  const energy = total(body.energy, 50000);
  validate(
    items.length || energy !== null,
    "Add a food or the energy of the meal.",
  );
  return {
    energy,
    protein: total(body.protein, 10000),
    carbs: total(body.carbs, 10000),
    fat: total(body.fat, 10000),
    items: JSON.stringify(items),
  };
}

const fields = `id,user_id AS ownerId,title,date,energy,protein,carbs,fat,items,photo_id AS photoId,${morePhotoIds("meal_more_photos", "meal_id", "meal_posts.id")},created_at AS createdAt,pair_id IS NOT NULL AS shared,values_shared AS valuesShared,slot`;
const present = (row) => ({
  ...withPhotoIds(row),
  // Foods saved before the diary existed are identified by their position.
  items: JSON.parse(row.items).map((item, i) => ({ id: `i${i}`, ...item })),
  shared: Boolean(row.shared),
  valuesShared: Boolean(row.valuesShared),
});
// A partner receives what the owner decided to share, and nothing to derive the rest.
const forPartner = ({ valuesShared, slot, ...post }) => ({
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
  items: JSON.stringify(parseItems(body.items)),
  values_shared: Number(choice(body.valuesShared)),
});
const choice = (value = true) => {
  validate(typeof value === "boolean");
  return value;
};
const goal = (value, max) => (value === null ? null : number(value, 1, max));

export function mealPostStore({ query, one, run, createOnce, photos }) {
  const save = (postId, values) =>
    run(
      `UPDATE meal_posts SET ${Object.keys(values)
        .map((key) => key + "=?")
        .join(",")} WHERE id=?`,
      ...Object.values(values),
      postId,
    );
  // The first photo stays in the row, which older releases read.
  const addMore = (uid, postId, more) => {
    for (const data of more)
      run(
        "INSERT INTO meal_more_photos VALUES(?,?)",
        photos.add(uid, data),
        postId,
      );
  };
  return {
    list(uid, pairId) {
      const own = query(
        `SELECT ${fields} FROM meal_posts WHERE user_id=? ORDER BY date DESC,created_at DESC,id LIMIT ${diaryLimit}`,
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
      const [first, ...more] = parsePhotos(body);
      const added = createOnce(
        "meal_posts",
        body.id,
        {
          user_id: uid,
          pair_id: pairId,
          ...details(body),
          slot: body.slot == null ? null : parseSlot(body.slot),
        },
        () => ({
          photo_id: first ? photos.add(uid, first) : null,
          created_at: now(),
        }),
      );
      if (added) addMore(uid, added, more);
      return added;
    },
    // Corrects an own meal. Its photos stay unless others are sent: a list names those
    // that stay by their ID and contains the new ones, which follow after them.
    edit(uid, postId, body) {
      const row = one(
        `SELECT ${fields} FROM meal_posts WHERE id=? AND user_id=?`,
        postId,
        uid,
      );
      if (!row) fail(404, "Meal not found");
      const values = {
        ...details(body),
        ...(body.slot === undefined ? {} : { slot: parseSlot(body.slot) }),
      };
      save(postId, values);
      if (body.photo === undefined && body.photos === undefined) return;
      const { photoIds } = present(row);
      const sent = parsePhotos(body, (image) =>
        photoIds.includes(image) ? image : parsePhoto(image),
      );
      const kept = photoIds.filter((photoId) => sent.includes(photoId));
      for (const photoId of photoIds)
        if (!kept.includes(photoId)) photos.remove(uid, photoId);
      const added = sent.filter((image) => typeof image !== "string");
      // The next photo takes the place of a removed first one. It is saved again, because
      // a photo that leaves the list of further ones is deleted.
      if (kept[0] !== row.photoId || !kept.length) {
        const next = kept.length ? photos.take(uid, kept[0]) : added.shift();
        run(
          "UPDATE meal_posts SET photo_id=? WHERE id=?",
          next ? photos.add(uid, next) : null,
          postId,
        );
      }
      addMore(uid, postId, added);
    },
    // Adds foods to the private list of one part of the day, or starts it. Foods that
    // are already there are skipped, so a repeated request never counts them twice.
    // A shared meal stays as it was shared.
    log(uid, body) {
      const date = activityDay(body.date);
      const slot = parseSlot(body.slot);
      const items = parseItems(body.items);
      validate(items.length && hasValues(items));
      items.forEach((item) => submissionId(item.id));
      const posts = query(
        `SELECT ${fields} FROM meal_posts WHERE user_id=? AND date=? ORDER BY created_at DESC,id`,
        uid,
        date,
      ).map(present);
      const known = new Set(
        posts.flatMap((post) => post.items.map((item) => item.id)),
      );
      const added = items.filter((item) => !known.has(item.id));
      if (!added.length) return;
      const open = posts.find(
        (post) =>
          post.slot === slot &&
          !post.shared &&
          isPlain(post) &&
          post.items.length + added.length <= maxItems,
      );
      if (open) save(open.id, fromItems([...open.items, ...added]));
      else
        createOnce("meal_posts", undefined, {
          user_id: uid,
          pair_id: null,
          title: slots[slot],
          date,
          slot,
          ...fromItems(added),
          values_shared: Number(choice(body.valuesShared)),
          created_at: now(),
        });
    },
    // Corrects the amount of one food, or removes it with null. Returns whether the
    // meal is gone, because nothing is left of it.
    changeItem(uid, postId, id, grams) {
      const row = one(
        `SELECT ${fields} FROM meal_posts WHERE id=? AND user_id=?`,
        postId,
        uid,
      );
      const post = row && present(row);
      if (!post?.items.some((item) => item.id === id) || !hasValues(post.items))
        fail(404, "Food not found");
      const items =
        grams === null
          ? post.items.filter((item) => item.id !== id)
          : post.items.map((item) =>
              item.id === id
                ? { ...item, grams: number(grams, 0.1, 10000, false) }
                : item,
            );
      if (items.length) save(postId, fromItems(items));
      else if (post.photoId)
        save(postId, {
          energy: null,
          protein: null,
          carbs: null,
          fat: null,
          items: "[]",
        });
      else {
        run("DELETE FROM meal_posts WHERE id=?", postId);
        return true;
      }
      return false;
    },
    goal: (uid) =>
      one(
        "SELECT energy,protein,carbs,fat FROM nutrition_goals WHERE user_id=?",
        uid,
      ) ?? { energy: null, protein: null, carbs: null, fat: null },
    setGoal: (uid, { energy, protein, carbs = null, fat = null }) =>
      run(
        `INSERT INTO nutrition_goals(user_id,energy,protein,carbs,fat) VALUES(?,?,?,?,?)
         ON CONFLICT(user_id) DO UPDATE SET energy=excluded.energy,protein=excluded.protein,carbs=excluded.carbs,fat=excluded.fat`,
        uid,
        goal(energy, 20000),
        goal(protein, 1000),
        goal(carbs, 2000),
        goal(fat, 1000),
      ),
    // Leaves the goals for nutrients as they are.
    setEnergyGoal: (uid, energy) =>
      run(
        `INSERT INTO nutrition_goals(user_id,energy) VALUES(?,?)
         ON CONFLICT(user_id) DO UPDATE SET energy=excluded.energy`,
        uid,
        energy,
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
      // Further photos end with the meal in the database itself.
      if (!post) fail(404, "Meal not found");
      run("DELETE FROM meal_posts WHERE id=?", postId);
      if (post.photo_id) photos.remove(uid, post.photo_id);
    },
  };
}
