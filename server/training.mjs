import { exercises, isExercise } from "../web/exercises.mjs";
import { feels, isTrainingDay, isTrainingPlan } from "../web/training.mjs";
import { activityDay, number, validate } from "./validation.mjs";

// The training plan and what was done in its workouts. A partner receives neither:
// they only see the activity itself, if it was shared.
export function migrateTraining(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS training_plans (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  days INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  level TEXT NOT NULL,
  equipment TEXT NOT NULL,
  avoid TEXT NOT NULL,
  started TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT 'home'
) STRICT;
CREATE TABLE IF NOT EXISTS training_exclusions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise TEXT NOT NULL,
  PRIMARY KEY (user_id, exercise)
) STRICT;
CREATE TABLE IF NOT EXISTS training_sessions (
  workout_id TEXT PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  entries TEXT NOT NULL
) STRICT;
`);
  // Plans from before the gym was added.
  if (
    !db
      .prepare("PRAGMA table_info(training_plans)")
      .all()
      .some(({ name }) => name === "place")
  )
    db.exec(
      "ALTER TABLE training_plans ADD COLUMN place TEXT NOT NULL DEFAULT 'home'",
    );
}

const parseEntry = (entry) => {
  validate(entry && typeof entry === "object" && isExercise(entry.exercise));
  const { exercise, reps, target, feel, kg } = entry;
  const most = exercises[exercise].hold ? 600 : 200;
  validate(Array.isArray(reps) && reps.length >= 1 && reps.length <= 6);
  validate(Array.isArray(target) && target.length === reps.length);
  validate(typeof feel === "string" && Object.hasOwn(feels, feel));
  return {
    exercise,
    reps: reps.map((n) => number(n, 0, most)),
    target: target.map((n) => number(n, 1, most)),
    feel,
    ...(kg === undefined ? {} : { kg: number(kg, 0.5, 500, false) }),
  };
};
const parseExercises = (list) => {
  validate(
    Array.isArray(list) &&
      list.length <= Object.keys(exercises).length &&
      list.every(isExercise),
  );
  return list;
};
// What was done in a workout of the plan, or null for any other activity.
export function parseTraining(training) {
  if (training === undefined) return null;
  validate(training && isTrainingDay(training.day));
  const { day, entries, excluded = [] } = training;
  validate(
    Array.isArray(entries) && entries.length >= 1 && entries.length <= 20,
  );
  return {
    day,
    entries: entries.map(parseEntry),
    excluded: parseExercises(excluded),
  };
}

export function trainingStore({ query, one, run }) {
  const excluded = (uid) =>
    query(
      "SELECT exercise FROM training_exclusions WHERE user_id=? ORDER BY exercise",
      uid,
    ).map(({ exercise }) => exercise);
  const exclude = (uid, list) => {
    for (const id of list)
      run("INSERT OR IGNORE INTO training_exclusions VALUES(?,?)", uid, id);
  };
  const plan = (uid) => {
    const row = one(
      "SELECT days,minutes,level,equipment,avoid,started,place FROM training_plans WHERE user_id=?",
      uid,
    );
    return row
      ? {
          ...row,
          equipment: JSON.parse(row.equipment),
          avoid: JSON.parse(row.avoid),
          excluded: excluded(uid),
        }
      : null;
  };
  const sessions = (uid, limit) =>
    query(
      `SELECT w.id AS workoutId,w.date,w.minutes,w.created_at AS createdAt,s.day,s.entries
       FROM training_sessions s JOIN workouts w ON w.id=s.workout_id
       WHERE w.user_id=? ORDER BY w.date DESC,w.created_at DESC LIMIT ?`,
      uid,
      limit,
    ).map((row) => ({ ...row, entries: JSON.parse(row.entries) }));
  return {
    // Enough history for the rules, which look at the last times of each exercise.
    of: (uid) => ({ plan: plan(uid), sessions: sessions(uid, 100) }),
    all: (uid) => ({
      plan: plan(uid),
      sessions: sessions(uid, -1),
      excluded: excluded(uid),
    }),
    // Changed settings keep the running six weeks, "restart" begins them again.
    set(uid, { restart = false, date, ...settings }) {
      validate(isTrainingPlan(settings) && typeof restart === "boolean");
      const today = activityDay(date);
      const {
        days,
        minutes,
        level,
        equipment,
        avoid,
        place = "home",
      } = settings;
      run(
        "INSERT OR REPLACE INTO training_plans(user_id,days,minutes,level,equipment,avoid,started,place) VALUES(?,?,?,?,?,?,?,?)",
        uid,
        days,
        minutes,
        level,
        JSON.stringify(equipment),
        JSON.stringify(avoid),
        (!restart && plan(uid)?.started) || today,
        place,
      );
    },
    // Finished workouts stay, so a new plan can build on them.
    remove: (uid) => run("DELETE FROM training_plans WHERE user_id=?", uid),
    // Exercises this person never wants to see, kept when the plan changes.
    setExcluded(uid, { exercises: list, excluded: out }) {
      validate(typeof out === "boolean");
      parseExercises(list);
      if (out) return exclude(uid, list);
      for (const id of list)
        run(
          "DELETE FROM training_exclusions WHERE user_id=? AND exercise=?",
          uid,
          id,
        );
    },
    save(uid, workoutId, { day, entries, excluded: list }) {
      run(
        "INSERT INTO training_sessions VALUES(?,?,?)",
        workoutId,
        day,
        JSON.stringify(entries),
      );
      exclude(uid, list);
    },
  };
}
