import { now } from "./primitives.mjs";

// Weekly goals a person reaches, and the exercise calories behind one of them.
// Calories are estimated from the private weight. They are therefore returned to their
// owner only; a partner learns that a goal was reached, never a calorie value.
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
const kinds = ["activity", "exercise"];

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
  const settings = (uid) =>
    one(
      "SELECT exercise_kcal AS kcal,exercise_pair_id AS exercise,activity_pair_id AS activity FROM goal_settings WHERE user_id=?",
      uid,
    ) ?? { kcal: null, exercise: null, activity: null };
  const targets = (uid) => ({
    activity: personalGoals(uid).personalGoalMinutes,
    exercise: settings(uid).kcal,
  });
  const change = (uid, column, value) =>
    run(
      `INSERT INTO goal_settings(user_id,${column}) VALUES(?,?)
       ON CONFLICT(user_id) DO UPDATE SET ${column}=excluded.${column}`,
      uid,
      value,
    );
  const share = (uid, kind, pairId) => {
    change(uid, `${kind}_pair_id`, pairId);
    if (!pairId)
      run(
        "UPDATE goal_results SET pair_id=NULL WHERE user_id=? AND kind=?",
        uid,
        kind,
      );
  };
  // Records or withdraws the results of one week. A result keeps the goal it was
  // reached with unless the goal itself has just been changed.
  function sync(uid, day, { goalChanged = false, keep = false } = {}) {
    const week = weekOf(day);
    const workouts = withEnergy(
      uid,
      query(
        "SELECT kind,minutes,date,kcal FROM workouts LEFT JOIN workout_energy ON workout_id=id WHERE user_id=? AND date>=? AND date<?",
        uid,
        week,
        shiftDays(week, 7),
      ),
    );
    const sum = (key) => workouts.reduce((n, w) => n + (w[key] ?? 0), 0);
    const totals = { activity: sum("minutes"), exercise: sum("kcal") };
    const goals = targets(uid);
    const sharing = settings(uid);
    // Entries added for older weeks do not announce a goal long after the fact.
    const recent = week >= shiftDays(weekOf(now().slice(0, 10)), -7);
    for (const kind of kinds) {
      const known = one(
        "SELECT target FROM goal_results WHERE user_id=? AND kind=? AND week=?",
        uid,
        kind,
        week,
      );
      const target = known && !goalChanged ? known.target : goals[kind];
      if (target == null || totals[kind] < target) {
        if (known && !keep)
          run(
            "DELETE FROM goal_results WHERE user_id=? AND kind=? AND week=?",
            uid,
            kind,
            week,
          );
      } else if (known) {
        if (goalChanged)
          run(
            "UPDATE goal_results SET target=?,pair_id=? WHERE user_id=? AND kind=? AND week=?",
            target,
            sharing[kind],
            uid,
            kind,
            week,
          );
      } else if (recent)
        run(
          "INSERT INTO goal_results(user_id,kind,week,date,target,reached_at,pair_id) VALUES(?,?,?,?,?,?,?)",
          uid,
          kind,
          week,
          workouts
            .map((w) => w.date)
            .sort()
            .at(-1),
          target,
          now(),
          sharing[kind],
        );
    }
  }
  const resultFields =
    "user_id AS ownerId,kind,week,date,reached_at AS reachedAt,pair_id IS NOT NULL AS shared";
  return {
    withEnergy,
    share,
    sync,
    // A new weight can only add results. It never takes back an announced goal.
    syncWeight(uid) {
      const today = now().slice(0, 10);
      sync(uid, today, { keep: true });
      sync(uid, shiftDays(today, -7), { keep: true });
    },
    setExerciseGoal(uid, kcal, pairId) {
      change(uid, "exercise_kcal", kcal);
      share(uid, "exercise", kcal === null ? null : pairId);
    },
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
    own(uid) {
      const { kcal, exercise, activity } = settings(uid);
      return {
        exerciseGoalKcal: kcal,
        exerciseGoalShared: Boolean(exercise),
        activityResultShared: Boolean(activity),
      };
    },
    // Which goals a partner has chosen to report, without their values.
    reported(uid, pairId) {
      const sharing = settings(uid);
      const goals = targets(uid);
      return kinds.filter(
        (kind) => sharing[kind] === pairId && goals[kind] != null,
      );
    },
    results: (uid, pairId) =>
      query(
        `SELECT ${resultFields} FROM goal_results WHERE user_id=? OR pair_id=? ORDER BY date DESC,kind LIMIT 200`,
        uid,
        pairId,
      ).map((row) => ({ ...row, shared: Boolean(row.shared) })),
    exportResults: (uid) =>
      query(
        "SELECT kind,week,date,target,reached_at AS reachedAt,pair_id IS NOT NULL AS shared FROM goal_results WHERE user_id=? ORDER BY week DESC,kind",
        uid,
      ).map((row) => ({ ...row, shared: Boolean(row.shared) })),
  };
}
