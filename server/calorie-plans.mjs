import {
  calorieLimit,
  correctionFor,
  correctionOf,
  isPlan,
  maxCorrection,
} from "../web/calories.mjs";
import { shiftDay } from "../web/diary.mjs";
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
-- What the comparison with the weight trend led to. A separate table, because older
-- releases write calorie_plans without naming its columns.
CREATE TABLE IF NOT EXISTS calorie_checks (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  correction INTEGER NOT NULL DEFAULT 0,
  weeks INTEGER NOT NULL DEFAULT 3 CHECK(weeks IN (3,4)),
  measured_from TEXT,
  quiet_until TEXT
) STRICT;
`);
}

export function caloriePlanStore({ one, run }) {
  const get = (uid) =>
    one(
      `SELECT sex,birth_year AS birthYear,height_cm AS heightCm,day,exercise,pace,
       kcal AS "limit",since,kept_on AS keptOn,
       COALESCE(correction,0) AS correction,COALESCE(weeks,3) AS weeks,
       measured_from AS measuredFrom,quiet_until AS quietUntil
       FROM calorie_plans LEFT JOIN calorie_checks USING(user_id) WHERE user_id=?`,
      uid,
    ) ?? null;
  const saveCheck = (uid, { correction, weeks, measuredFrom, quietUntil }) =>
    run(
      "INSERT OR REPLACE INTO calorie_checks VALUES(?,?,?,?,?)",
      uid,
      correction,
      weeks,
      measuredFrom,
      quietUntil,
    );
  // The person keeps the goal, so a slower pace is not proposed for two weeks.
  const keep = (uid, date) =>
    run("UPDATE calorie_plans SET kept_on=? WHERE user_id=?", date, uid);
  return {
    get,
    keep,
    // Returns the resulting limit. The weight belongs to the private weight history.
    set(uid, plan, { goalKg, date }) {
      validate(isPlan(plan));
      const { sex, birthYear, heightCm, day, exercise, pace } = plan;
      const before = get(uid);
      const weeks = plan.weeks ?? before?.weeks ?? 3;
      validate([3, 4].includes(weeks));
      const correction = correctionOf(plan, before);
      const { limit } = calorieLimit({ ...plan, correction }, { goalKg });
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
      saveCheck(uid, {
        correction,
        weeks,
        measuredFrom: same ? before.measuredFrom : null,
        quietUntil: same ? before.quietUntil : null,
      });
      return limit;
    },
    // Sets the limit that a person chose after the comparison with the weight trend.
    correct(uid, limit, { kg, goalKg, date }) {
      const plan = { ...get(uid), kg };
      const correction = correctionFor(plan, limit);
      validate(
        Math.abs(limit - plan.limit) <= 200 &&
          Math.abs(correction) <= maxCorrection &&
          calorieLimit({ ...plan, correction }, { goalKg }).limit === limit,
      );
      run(
        "UPDATE calorie_plans SET kcal=?,since=? WHERE user_id=?",
        limit,
        date,
        uid,
      );
      saveCheck(uid, { ...plan, correction });
    },
    // Any answer starts a new comparison. Better logging is looked at after two weeks.
    answered(uid, choice, date) {
      const log = choice === "log";
      const plan = get(uid);
      saveCheck(uid, {
        ...plan,
        measuredFrom: log ? plan.measuredFrom : date,
        quietUntil: log ? shiftDay(date, 14) : null,
      });
      keep(uid, date);
    },
  };
}
