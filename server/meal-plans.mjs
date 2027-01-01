import { randomBytes } from "node:crypto";
import { day, fail, text, validate } from "./validation.mjs";
import { now } from "./primitives.mjs";
import { mealContent, parseSlot } from "./meal-posts.mjs";
import { planDays, shiftDay } from "../web/diary.mjs";

const maxSaved = 200;
const maxPlanned = 50;

// Meals a person saved under a name of their own, and meals they intend to eat. Both are
// separate from "meal_posts", so nothing planned is ever counted as eaten or shared.
// A partner never receives them. Cooking dates planned as a pair live in "meals".
export function migrateMealPlans(db) {
  const content = `
  slot TEXT NOT NULL CHECK(slot IN ('breakfast','lunch','dinner','snack')),
  energy REAL,
  protein REAL,
  carbs REAL,
  fat REAL,
  items TEXT NOT NULL,
  created_at TEXT NOT NULL`;
  db.exec(`
CREATE TABLE IF NOT EXISTS saved_meals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,${content}
) STRICT;
CREATE INDEX IF NOT EXISTS saved_meals_owner ON saved_meals(user_id);
CREATE TABLE IF NOT EXISTS planned_meals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  title TEXT,${content}
) STRICT;
CREATE INDEX IF NOT EXISTS planned_meals_owner ON planned_meals(user_id,date);
`);
}

const present = ({ items, ...row }) => ({ ...row, items: JSON.parse(items) });
const values = "slot,energy,protein,carbs,fat,items";
// Foods get their identifiers when they are eaten.
const content = (body) => {
  const { items, ...totals } = mealContent(body);
  return {
    ...totals,
    items: JSON.stringify(JSON.parse(items).map(({ id, ...item }) => item)),
  };
};
const utcDay = () => new Date().toISOString().slice(0, 10);
function planDay(value) {
  const date = day(value);
  // One day of room at both ends, because civil dates differ around the world.
  validate(
    date >= shiftDay(utcDay(), -1) && date <= shiftDay(utcDay(), planDays + 1),
    `You can plan from today up to ${planDays} days ahead.`,
  );
  return date;
}

export function savedMealStore({ query, one, run, createOnce }) {
  const list = (uid) =>
    query(
      `SELECT id,title,${values} FROM saved_meals WHERE user_id=? ORDER BY created_at DESC,id`,
      uid,
    ).map(present);
  const freeTitle = (uid, value, id) => {
    const title = text(value, 100);
    const same = (other) =>
      other.id !== id && other.title.toLowerCase() === title.toLowerCase();
    if (list(uid).some(same))
      fail(409, "You already have a saved meal with this name.");
    return title;
  };
  return {
    list,
    add(uid, body) {
      const title = freeTitle(uid, body.title, body.id);
      const known =
        body.id !== undefined &&
        one("SELECT id FROM saved_meals WHERE id=?", String(body.id));
      if (!known && list(uid).length >= maxSaved)
        fail(409, `You can save up to ${maxSaved} meals. Remove some first.`);
      createOnce(
        "saved_meals",
        body.id,
        { user_id: uid, title, slot: parseSlot(body.slot), ...content(body) },
        { created_at: now() },
      );
    },
    edit(uid, id, body) {
      if (!one("SELECT id FROM saved_meals WHERE id=? AND user_id=?", id, uid))
        fail(404, "Saved meal not found");
      const meal = { title: freeTitle(uid, body.title, id), ...content(body) };
      run(
        "UPDATE saved_meals SET title=?,energy=?,protein=?,carbs=?,fat=?,items=? WHERE id=?",
        meal.title,
        meal.energy,
        meal.protein,
        meal.carbs,
        meal.fat,
        meal.items,
        id,
      );
    },
    remove(uid, id) {
      if (
        !run("DELETE FROM saved_meals WHERE id=? AND user_id=?", id, uid)
          .changes
      )
        fail(404, "Saved meal not found");
    },
  };
}

export function mealPlanStore({ query, one, run, createOnce, mealPosts }) {
  const rows = (uid, since) =>
    query(
      `SELECT id,date,title,${values} FROM planned_meals WHERE user_id=? AND date>=? ORDER BY date,created_at,id`,
      uid,
      since,
    ).map(present);
  return {
    // Plans that were never ticked off stay visible on their day for a month.
    list: (uid) => rows(uid, shiftDay(utcDay(), -31)),
    all: (uid) => rows(uid, ""),
    add(uid, body) {
      const date = planDay(body.date);
      const known =
        body.id !== undefined &&
        one("SELECT id FROM planned_meals WHERE id=?", String(body.id));
      if (
        !known &&
        one(
          "SELECT count(*) AS n FROM planned_meals WHERE user_id=? AND date=?",
          uid,
          date,
        ).n >= maxPlanned
      )
        fail(409, `You can plan up to ${maxPlanned} entries a day.`);
      createOnce(
        "planned_meals",
        body.id,
        {
          user_id: uid,
          date,
          title: body.title == null ? null : text(body.title, 100),
          slot: parseSlot(body.slot),
          ...content(body),
        },
        { created_at: now() },
      );
    },
    edit(uid, id, body) {
      const meal = content(body);
      if (
        !run(
          "UPDATE planned_meals SET energy=?,protein=?,carbs=?,fat=?,items=? WHERE id=? AND user_id=?",
          meal.energy,
          meal.protein,
          meal.carbs,
          meal.fat,
          meal.items,
          id,
          uid,
        ).changes
      )
        fail(404, "Planned meal not found");
    },
    remove(uid, id) {
      if (
        !run("DELETE FROM planned_meals WHERE id=? AND user_id=?", id, uid)
          .changes
      )
        fail(404, "Planned meal not found");
    },
    // Moves planned meals into the diary of their day. Both happen in one transaction,
    // and a plan that is already gone is skipped, so a repeated request adds nothing.
    eat(uid, { ids, valuesShared }) {
      validate(Array.isArray(ids) && ids.length && ids.length <= maxPlanned);
      for (const id of new Set(ids)) {
        validate(typeof id === "string");
        const row = one(
          `SELECT date,title,${values} FROM planned_meals WHERE id=? AND user_id=?`,
          id,
          uid,
        );
        if (!row) continue;
        const { title, items, ...meal } = present(row);
        if (title === null)
          mealPosts.log(uid, {
            ...meal,
            valuesShared,
            items: items.map((item) => ({
              ...item,
              id: randomBytes(16).toString("hex"),
            })),
          });
        else mealPosts.add(uid, null, { ...meal, title, items, valuesShared });
        run("DELETE FROM planned_meals WHERE id=?", id);
      }
    },
  };
}
