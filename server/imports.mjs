import { randomBytes } from "node:crypto";
import { activityDay, fail, number, text, validate } from "./validation.mjs";
import { now, sha } from "./primitives.mjs";

export const importPath = "/api/import/workouts";

export function migrateImports(db) {
  // A token only allows adding workouts. Its plaintext is returned once and never stored.
  // An import is remembered by its start, also after the activity was deleted, so that
  // sending the same days again adds nothing twice.
  db.exec(`
CREATE TABLE IF NOT EXISTS import_tokens (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  digest TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  used_at TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS workout_imports (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at TEXT NOT NULL,
  workout_id TEXT REFERENCES workouts(id) ON DELETE SET NULL,
  PRIMARY KEY(user_id,started_at)
) STRICT;
CREATE INDEX IF NOT EXISTS workout_imports_workout ON workout_imports(workout_id);
`);
}

// Names used by Apple in English and German.
const kinds = [
  [/ski|skat|eislauf/i, "Other"],
  [/walk|hik|gehen|wander/i, "Walking"],
  [/run|lauf/i, "Running"],
  [/cycl|bik|radfahr|fahrrad/i, "Cycling"],
  [/strength|kraft/i, "Strength training"],
  [/yoga|pilates|flexib|stretch|mobil|dehn/i, "Yoga / Mobility"],
  [/swim|schwimm/i, "Swimming"],
];
const kindOf = (value) => {
  const name = text(value, 80);
  const kind = kinds.find(([pattern]) => pattern.test(name))?.[1] ?? "Other";
  // Keeps the name of an activity that ZWEI has no kind for.
  return { kind, note: kind === "Other" ? name : null };
};

const toNumber = (value) =>
  typeof value === "number"
    ? value
    : Number(
        /\d+(?:[.,]\d+)?/.exec(String(value))?.[0].replace(",", ".") ?? NaN,
      );
// Shortcuts passes a duration as a number of seconds, a clock time or a text such as
// "1 hr 5 min", depending on how the person inserts it.
export function minutesOf(value) {
  const message = "Send the duration of the workout.";
  validate(
    typeof value === "number" ||
      (typeof value === "string" && value.length <= 40),
    message,
  );
  let seconds;
  const clock = /^\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/.exec(value);
  if (clock)
    seconds =
      clock[3] === undefined
        ? clock[1] * 60 + Number(clock[2])
        : clock[1] * 3600 + clock[2] * 60 + Number(clock[3]);
  else {
    const parts = [
      ...String(value).matchAll(/(\d+(?:[.,]\d+)?)\s*(h|std|m|s)/gi),
    ];
    seconds = parts.length
      ? parts.reduce(
          (sum, [, amount, unit]) =>
            sum +
            toNumber(amount) *
              { h: 3600, std: 3600, m: 60, s: 1 }[unit.toLowerCase()],
          0,
        )
      : toNumber(value);
  }
  validate(Number.isFinite(seconds), message);
  return number(Math.max(1, Math.round(seconds / 60)), 1, 1440);
}
// Calories are optional, so an unclear value is left out and estimated instead.
function energyOf(value) {
  if (value === undefined || value === null || /kj/i.test(value)) return null;
  const kcal = Math.round(toNumber(value));
  return kcal >= 10 && kcal <= 20000 ? kcal : null;
}
// The distance is optional too. A plain number has no clear unit and is left out.
export function metersOf(value) {
  const [, amount, unit] =
    /^\s*(\d+(?:[.,]\d+)*)\s*(km|mi|m)\b/i.exec(value ?? "") ?? [];
  if (!unit) return null;
  const metres = unit.toLowerCase() === "m";
  // "5.230 m" and "5,230 m" group thousands, "5.230 km" does not.
  const meters = Math.round(
    toNumber(metres ? amount.replace(/[.,](?=\d{3}(?!\d))/g, "") : amount) *
      { km: 1000, mi: 1609.344, m: 1 }[unit.toLowerCase()],
  );
  return meters >= 1 && meters <= 1000000 ? meters : null;
}
function startOf(value) {
  const message = "Send the start date in ISO 8601 format including the time.";
  validate(
    typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(
        value,
      ),
    message,
  );
  const started = new Date(value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  validate(Number.isFinite(started.getTime()), message);
  validate(started <= new Date(), "The workout is in the future.");
  // The day at the place of the workout, not in UTC.
  return {
    startedAt: started.toISOString(),
    date: activityDay(value.slice(0, 10)),
  };
}

export function importStore({ one, run }) {
  // Apps round the start of the same activity differently.
  const imported = (uid, startedAt) =>
    one(
      "SELECT started_at AS startedAt,workout_id AS workoutId FROM workout_imports WHERE user_id=? AND ABS(unixepoch(started_at)-unixepoch(?))<=120 ORDER BY workout_id IS NULL LIMIT 1",
      uid,
      startedAt,
    );
  return {
    status: (uid) =>
      one(
        "SELECT created_at AS createdAt,used_at AS usedAt FROM import_tokens WHERE user_id=?",
        uid,
      ) ?? null,
    // A new token replaces the previous one.
    create(uid) {
      const token = randomBytes(32).toString("hex");
      run(
        "INSERT INTO import_tokens VALUES(?,?,?,NULL) ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,created_at=excluded.created_at,used_at=NULL",
        uid,
        sha(token),
        now(),
      );
      return token;
    },
    revoke: (uid) => run("DELETE FROM import_tokens WHERE user_id=?", uid),
    authenticate(token) {
      const owner =
        typeof token === "string" && /^[0-9a-f]{64}$/.test(token)
          ? one("SELECT user_id FROM import_tokens WHERE digest=?", sha(token))
          : null;
      if (!owner) fail(401, "The import key is not valid.");
      return owner.user_id;
    },
    parse: (body) => ({
      ...kindOf(body.type),
      minutes: minutesOf(body.duration),
      kcal: energyOf(body.calories),
      meters: metersOf(body.distance),
      ...startOf(body.start),
    }),
    // Remembers an activity from a file. Unlike an automatic import, choosing a file
    // again restores an activity that was deleted.
    remember(uid, value, workoutId) {
      const { startedAt } = startOf(value);
      if (imported(uid, startedAt)?.workoutId)
        fail(409, "This activity is already in your activities.");
      run(
        "INSERT INTO workout_imports VALUES(?,?,?) ON CONFLICT(user_id,started_at) DO UPDATE SET workout_id=excluded.workout_id",
        uid,
        startedAt,
        workoutId,
      );
    },
    // Whether the workout is new. "add" stores the activity and returns its ID.
    add(uid, workout, add) {
      run("UPDATE import_tokens SET used_at=? WHERE user_id=?", now(), uid);
      const { startedAt, date, kind, minutes } = workout;
      if (imported(uid, startedAt)) return false;
      // The same activity may already have been recorded or entered in ZWEI.
      const known = one(
        `SELECT id FROM workouts WHERE user_id=? AND date=? AND kind=? AND ABS(minutes-?)<=?
         AND id NOT IN (SELECT workout_id FROM workout_imports WHERE user_id=? AND workout_id IS NOT NULL)
         ORDER BY ABS(minutes-?) LIMIT 1`,
        uid,
        date,
        kind,
        minutes,
        Math.max(3, Math.round(minutes * 0.15)),
        uid,
        minutes,
      )?.id;
      run(
        "INSERT INTO workout_imports VALUES(?,?,?)",
        uid,
        startedAt,
        known ?? add(),
      );
      return !known;
    },
  };
}
