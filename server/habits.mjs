// The only shared routine data is a checked, explicitly shared row for the current pair.
export const routineKinds = Object.freeze(["movement", "food", "rest"]);

export function migrateHabits(db) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS routine_entries (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pair_id TEXT REFERENCES pairs(id) ON DELETE SET NULL,
    kind TEXT NOT NULL CHECK(kind IN ('movement','food','rest')),
    date TEXT NOT NULL,
    checked INTEGER NOT NULL CHECK(checked IN (0,1)),
    CHECK(checked=1 OR pair_id IS NULL),
    UNIQUE(user_id,kind,date)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS routine_owner ON routine_entries(user_id,date);
  CREATE INDEX IF NOT EXISTS routine_pair ON routine_entries(pair_id,date);
  CREATE TABLE IF NOT EXISTS personal_goals (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    minutes INTEGER CHECK(minutes BETWEEN 1 AND 10080)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS pair_day_goals (
    pair_id TEXT PRIMARY KEY REFERENCES pairs(id) ON DELETE CASCADE,
    days INTEGER CHECK(days BETWEEN 1 AND 7)
  ) STRICT;`);
}

export function habits({ query, one, run }) {
  const setRoutine = ({ id, uid, pairId, kind, date, checked, shared }) => {
    run(
      `INSERT INTO routine_entries(id,user_id,pair_id,kind,date,checked) VALUES(?,?,?,?,?,?)
      ON CONFLICT(user_id,kind,date) DO UPDATE SET checked=excluded.checked,pair_id=excluded.pair_id`,
      id,
      uid,
      checked && shared ? pairId : null,
      kind,
      date,
      checked ? 1 : 0,
    );
  };
  const routineRows = (uid, pairId) =>
    query(
      `SELECT id,user_id AS ownerId,kind,date,checked,pair_id IS NOT NULL AS shared
    FROM routine_entries WHERE user_id=? OR (pair_id=? AND checked=1) ORDER BY date DESC,id LIMIT 500`,
      uid,
      pairId,
    ).map((row) => ({
      ...row,
      checked: Boolean(row.checked),
      shared: Boolean(row.shared),
    }));
  const dayGoal = (pairId) =>
    one("SELECT days FROM pair_day_goals WHERE pair_id=?", pairId)?.days ??
    null;
  const setDayGoal = (pairId, days) =>
    run(
      "INSERT INTO pair_day_goals VALUES(?,?) ON CONFLICT(pair_id) DO UPDATE SET days=excluded.days",
      pairId,
      days,
    );
  const personalGoal = (uid) =>
    one("SELECT minutes FROM personal_goals WHERE user_id=?", uid)?.minutes ??
    null;
  const setPersonalGoal = (uid, minutes) =>
    run(
      "INSERT INTO personal_goals VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET minutes=excluded.minutes",
      uid,
      minutes,
    );
  // Unique dates where both members made at least one explicitly shared contribution.
  // A routine counts as a connection, never as exercise minutes.
  const connectedDays = (pairId) =>
    query(
      `SELECT date FROM (
    SELECT user_id,date FROM workouts WHERE pair_id=?
    UNION SELECT user_id,date FROM routine_entries WHERE pair_id=? AND checked=1
  ) GROUP BY date HAVING COUNT(DISTINCT user_id)=2 ORDER BY date DESC LIMIT 400`,
      pairId,
      pairId,
    ).map((row) => row.date);
  const ownExport = (uid) => ({
    routines: query(
      "SELECT kind,date,checked,pair_id IS NOT NULL AS shared FROM routine_entries WHERE user_id=? ORDER BY date DESC",
      uid,
    ).map((row) => ({
      ...row,
      checked: Boolean(row.checked),
      shared: Boolean(row.shared),
    })),
    personalGoalMinutes: personalGoal(uid),
  });
  return {
    setRoutine,
    routineRows,
    dayGoal,
    setDayGoal,
    personalGoal,
    setPersonalGoal,
    connectedDays,
    ownExport,
  };
}
