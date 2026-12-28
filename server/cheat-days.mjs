import { activityDay, fail, validate } from "./validation.mjs";
import { weekOf } from "./goals.mjs";

// One day a week without a daily goal. It counts from the day itself, so it can be
// taken or taken back only while that day lasts. A partner never receives it.
export function migrateCheatDays(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS cheat_days (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week TEXT NOT NULL,
  date TEXT NOT NULL,
  PRIMARY KEY(user_id,week)
) STRICT;
`);
}

export function cheatDayStore({ query, one, run }) {
  return {
    list: (uid) =>
      query(
        "SELECT date FROM cheat_days WHERE user_id=? ORDER BY date DESC",
        uid,
      ).map((row) => row.date),
    set(uid, { date, active }) {
      validate(typeof active === "boolean");
      const today = activityDay(date);
      // The person's civil date can be one day behind the server's.
      validate(
        today >= new Date(Date.now() - 864e5).toISOString().slice(0, 10),
        "A cheat day can only be changed on the day itself.",
      );
      const week = weekOf(today);
      const used = one(
        "SELECT date FROM cheat_days WHERE user_id=? AND week=?",
        uid,
        week,
      )?.date;
      if (used && used !== today)
        fail(409, "You have already used your cheat day this week.");
      if (!active)
        run("DELETE FROM cheat_days WHERE user_id=? AND week=?", uid, week);
      else if (!used)
        run("INSERT INTO cheat_days VALUES(?,?,?)", uid, week, today);
    },
  };
}
