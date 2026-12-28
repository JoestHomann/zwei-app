import { calorieLimit, isPlan } from "../web/calories.mjs";
import { validate } from "./validation.mjs";

// What the daily calorie limit was calculated from. A partner never receives any of it.
export function migrateCaloriePlans(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS calorie_plans (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sex TEXT NOT NULL,
  birth_year INTEGER NOT NULL,
  height_cm INTEGER NOT NULL,
  day TEXT NOT NULL,
  exercise TEXT NOT NULL,
  pace REAL NOT NULL,
  kcal INTEGER NOT NULL,
  since TEXT NOT NULL,
  kept_on TEXT
) STRICT;
`);
}

export function caloriePlanStore({ one, run }) {
  const get = (uid) =>
    one(
      `SELECT sex,birth_year AS birthYear,height_cm AS heightCm,day,exercise,pace,
       kcal AS "limit",since,kept_on AS keptOn FROM calorie_plans WHERE user_id=?`,
      uid,
    ) ?? null;
  return {
    get,
    // Returns the resulting limit. The weight belongs to the private weight history.
    set(uid, plan, { goalKg, date }) {
      validate(isPlan(plan));
      const { sex, birthYear, heightCm, day, exercise, pace } = plan;
      const { limit } = calorieLimit(plan, { goalKg });
      const before = get(uid);
      // Days before a new limit are not measured against it.
      const same = before?.limit === limit;
      run(
        "INSERT OR REPLACE INTO calorie_plans VALUES(?,?,?,?,?,?,?,?,?,?)",
        uid,
        sex,
        birthYear,
        heightCm,
        day,
        exercise,
        pace,
        limit,
        same ? before.since : date,
        same ? before.keptOn : null,
      );
      return limit;
    },
    // The person keeps the goal, so a slower pace is not proposed for two weeks.
    keep: (uid, date) =>
      run("UPDATE calorie_plans SET kept_on=? WHERE user_id=?", date, uid),
  };
}
