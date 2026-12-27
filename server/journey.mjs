// A symbolic shared journey, quantified solely in explicitly shared activity minutes.
export function migrateJourney(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS journeys (
   pair_id TEXT PRIMARY KEY REFERENCES pairs(id) ON DELETE CASCADE,
   start_day TEXT NOT NULL,
   target_minutes INTEGER NOT NULL CHECK(target_minutes BETWEEN 1 AND 100000)
 ) STRICT;`);
}
export function journeyStore({ one, run }) {
  const get = (pairId) => {
    const row = one(
      "SELECT start_day AS startDay,target_minutes AS targetMinutes FROM journeys WHERE pair_id=?",
      pairId,
    );
    if (!row) return null;
    const total = one(
      "SELECT COALESCE(SUM(minutes),0) AS total FROM workouts WHERE pair_id=? AND date>=?",
      pairId,
      row.startDay,
    ).total;
    return { ...row, totalMinutes: total };
  };
  const set = (pairId, startDay, targetMinutes) => {
    if (targetMinutes == null) {
      run("DELETE FROM journeys WHERE pair_id=?", pairId);
      return;
    }
    run(
      "INSERT INTO journeys VALUES(?,?,?) ON CONFLICT(pair_id) DO UPDATE SET start_day=excluded.start_day,target_minutes=excluded.target_minutes",
      pairId,
      startDay,
      targetMinutes,
    );
  };
  return { get, set };
}
