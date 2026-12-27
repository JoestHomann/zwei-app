import { now } from "./primitives.mjs";

// Weekly activity goals a person reaches, and the exercise calories of activities.
// Calories are estimated from the private weight. They are therefore returned to their
// owner only; a partner learns that a goal was reached, never a private value.
export function migrateGoals(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS workout_energy (
  workout_id TEXT PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE,
  kcal INTEGER NOT NULL CHECK(kcal BETWEEN 1 AND 20000)
) STRICT;
CREATE TABLE IF NOT EXISTS goal_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  exercise_kcal INTEGER CHECK(exercise_kcal BETWEEN 1 AND 100000),
  exercise_pair_id TEXT REFERENCES pairs(id) ON DELETE SET NULL,
  activity_pair_id TEXT REFERENCES pairs(id) ON DELETE SET NULL
) STRICT;
CREATE TABLE IF NOT EXISTS goal_results (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('activity','exercise')),
  week TEXT NOT NULL,
  date TEXT NOT NULL,
  target INTEGER NOT NULL,
  reached_at TEXT NOT NULL,
  pair_id TEXT REFERENCES pairs(id) ON DELETE SET NULL,
  PRIMARY KEY(user_id,kind,week)
) STRICT;
CREATE INDEX IF NOT EXISTS goal_results_pair ON goal_results(pair_id,date);
`);
}

// MET values of the 2024 Adult Compendium of Physical Activities (pacompendium.com),
// codes 17190, 12020, 01014, 02054, 02150 and 18240.
const met = {
  Walking: 3.8,
  Running: 7.5,
  Cycling: 7,
  "Strength training": 3.5,
  "Yoga / Mobility": 2.3,
  Swimming: 5.8,
};
// Active calories without the resting rate of 1 MET, comparable to what watches show.
export const estimateKcal = (kind, minutes, kg) =>
  Object.hasOwn(met, kind) && kg
    ? Math.round(((met[kind] - 1) * kg * minutes) / 60)
    : null;

const shiftDays = (day, count) =>
  new Date(Date.parse(day + "T00:00:00Z") + count * 864e5)
    .toISOString()
    .slice(0, 10);
export const weekOf = (day) =>
  shiftDays(day, -((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7));

export function goalStore({ query, one, run, personalGoals }) {
  // The weight of that time: the latest entry up to the day, otherwise the first one.
  function weightAt(uid) {
    const weights = query(
      "SELECT grams/1000.0 AS kg,date FROM weights WHERE user_id=? ORDER BY date,id",
      uid,
    );
    return (day) =>
      (weights.findLast((entry) => entry.date <= day) ?? weights[0])?.kg;
  }
  function withEnergy(uid, workouts) {
    const weight = weightAt(uid);
    return workouts.map((w) => ({
      ...w,
      kcal: w.kcal ?? estimateKcal(w.kind, w.minutes, weight(w.date)),
      kcalEstimated: w.kcal == null,
    }));
  }
  const sharedWith = (uid) =>
    one("SELECT activity_pair_id AS id FROM goal_settings WHERE user_id=?", uid)
      ?.id ?? null;
  const share = (uid, pairId) => {
    run(
      `INSERT INTO goal_settings(user_id,activity_pair_id) VALUES(?,?)
       ON CONFLICT(user_id) DO UPDATE SET activity_pair_id=excluded.activity_pair_id`,
      uid,
      pairId,
    );
    if (!pairId)
      run(
        "UPDATE goal_results SET pair_id=NULL WHERE user_id=? AND kind='activity'",
        uid,
      );
  };
  // Records or withdraws the result of one week. A result keeps the goal it was
  // reached with unless the goal itself has just been changed.
  function sync(uid, day, { goalChanged = false } = {}) {
    const week = weekOf(day);
    const { total, last } = one(
      "SELECT COALESCE(SUM(minutes),0) AS total,MAX(date) AS last FROM workouts WHERE user_id=? AND date>=? AND date<?",
      uid,
      week,
      shiftDays(week, 7),
    );
    const known = one(
      "SELECT target FROM goal_results WHERE user_id=? AND kind='activity' AND week=?",
      uid,
      week,
    );
    const target =
      known && !goalChanged
        ? known.target
        : personalGoals(uid).personalGoalMinutes;
    // Entries added for older weeks do not announce a goal long after the fact.
    const recent = week >= shiftDays(weekOf(now().slice(0, 10)), -7);
    if (target == null || total < target)
      run(
        "DELETE FROM goal_results WHERE user_id=? AND kind='activity' AND week=?",
        uid,
        week,
      );
    else if (known && goalChanged)
      run(
        "UPDATE goal_results SET target=?,pair_id=? WHERE user_id=? AND kind='activity' AND week=?",
        target,
        sharedWith(uid),
        uid,
        week,
      );
    else if (!known && recent)
      run(
        "INSERT INTO goal_results(user_id,kind,week,date,target,reached_at,pair_id) VALUES(?,'activity',?,?,?,?,?)",
        uid,
        week,
        last,
        target,
        now(),
        sharedWith(uid),
      );
    // Whether the partner has just learned about a newly reached goal.
    return Boolean(
      !known && recent && total >= (target ?? Infinity) && sharedWith(uid),
    );
  }
  const resultFields =
    "user_id AS ownerId,kind,week,date,reached_at AS reachedAt,pair_id IS NOT NULL AS shared";
  return {
    withEnergy,
    share,
    sync,
    setEnergy(workoutId, kcal) {
      if (kcal === null)
        run("DELETE FROM workout_energy WHERE workout_id=?", workoutId);
      else
        run(
          "INSERT INTO workout_energy VALUES(?,?) ON CONFLICT(workout_id) DO UPDATE SET kcal=excluded.kcal",
          workoutId,
          kcal,
        );
    },
    own: (uid) => ({ activityResultShared: Boolean(sharedWith(uid)) }),
    // Whether a partner has chosen to report reaching the own goal, without its value.
    reports: (uid, pairId) =>
      sharedWith(uid) === pairId &&
      personalGoals(uid).personalGoalMinutes != null,
    results: (uid, pairId) =>
      query(
        `SELECT ${resultFields} FROM goal_results WHERE kind='activity' AND (user_id=? OR pair_id=?) ORDER BY date DESC LIMIT 200`,
        uid,
        pairId,
      ).map((row) => ({ ...row, shared: Boolean(row.shared) })),
    exportResults: (uid) =>
      query(
        "SELECT kind,week,date,target,reached_at AS reachedAt,pair_id IS NOT NULL AS shared FROM goal_results WHERE user_id=? AND kind='activity' ORDER BY week DESC",
        uid,
      ).map((row) => ({ ...row, shared: Boolean(row.shared) })),
  };
}
