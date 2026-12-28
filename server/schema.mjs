export const addColumn = (db, table, column, type) => {
  if (
    !db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .some(({ name }) => name === column)
  )
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
};
export function migrateBase(db) {
  db.exec(`
PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
PRAGMA secure_delete=ON;
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS account_tokens (digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset')), issued_at TEXT NOT NULL, expires_at TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS pairs (id TEXT PRIMARY KEY, goal_minutes INTEGER NOT NULL DEFAULT 120, reunion_date TEXT) STRICT;
CREATE TABLE IF NOT EXISTS profile_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  setup_complete INTEGER NOT NULL DEFAULT 1 CHECK(setup_complete IN (0,1)),
  time_zone TEXT,
  time_zone_pair_id TEXT REFERENCES pairs(id) ON DELETE SET NULL,
  CHECK(time_zone IS NOT NULL OR time_zone_pair_id IS NULL)
) STRICT;
CREATE TABLE IF NOT EXISTS members (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, pair_id TEXT NOT NULL REFERENCES pairs(id) ON DELETE CASCADE) STRICT;
CREATE INDEX IF NOT EXISTS members_pair ON members(pair_id);
CREATE TRIGGER IF NOT EXISTS member_limit BEFORE INSERT ON members WHEN (SELECT count(*) FROM members WHERE pair_id=NEW.pair_id)>=2 BEGIN SELECT RAISE(ABORT,'pair full'); END;
CREATE TABLE IF NOT EXISTS invites (digest TEXT PRIMARY KEY, user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS workouts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, pair_id TEXT REFERENCES pairs(id) ON DELETE SET NULL, kind TEXT NOT NULL, minutes INTEGER NOT NULL, date TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS weights (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, grams INTEGER NOT NULL CHECK(grams BETWEEN 20000 AND 500000), date TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS checkins (id TEXT PRIMARY KEY, pair_id TEXT NOT NULL REFERENCES pairs(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, mood TEXT NOT NULL, date TEXT NOT NULL, UNIQUE(pair_id,user_id,date)) STRICT;
CREATE TABLE IF NOT EXISTS encouragements (id TEXT PRIMARY KEY, pair_id TEXT NOT NULL REFERENCES pairs(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, date TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS dates (id TEXT PRIMARY KEY, pair_id TEXT NOT NULL REFERENCES pairs(id) ON DELETE CASCADE, creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, date TEXT NOT NULL, minutes INTEGER NOT NULL, status TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS participation (date_id TEXT NOT NULL REFERENCES dates(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, completed INTEGER NOT NULL DEFAULT 0, ready_until TEXT, PRIMARY KEY(date_id,user_id)) STRICT;
CREATE TABLE IF NOT EXISTS meals (id TEXT PRIMARY KEY, pair_id TEXT NOT NULL REFERENCES pairs(id) ON DELETE CASCADE, creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, date TEXT NOT NULL, notes TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS meal_state (meal_id TEXT NOT NULL REFERENCES meals(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, state TEXT NOT NULL, PRIMARY KEY(meal_id,user_id)) STRICT;
CREATE INDEX IF NOT EXISTS workouts_owner ON workouts(user_id,date);
CREATE INDEX IF NOT EXISTS workouts_pair ON workouts(pair_id,date);
CREATE INDEX IF NOT EXISTS weights_owner ON weights(user_id,date);
CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(user_id);
CREATE INDEX IF NOT EXISTS account_tokens_owner ON account_tokens(user_id,purpose,issued_at);
CREATE INDEX IF NOT EXISTS account_tokens_expiry ON account_tokens(expires_at);
CREATE INDEX IF NOT EXISTS checkins_pair ON checkins(pair_id,date);
CREATE INDEX IF NOT EXISTS encouraging_pair ON encouragements(pair_id,date);
CREATE INDEX IF NOT EXISTS dates_pair ON dates(pair_id,date);
CREATE INDEX IF NOT EXISTS meals_pair ON meals(pair_id,date);
`);
  // Rebuilds older databases once, because data deleted before secure_delete was
  // enabled can still be present in unused parts of the file.
  if (db.prepare("PRAGMA user_version").get().user_version < 1)
    db.exec("VACUUM; PRAGMA user_version=1; PRAGMA wal_checkpoint(TRUNCATE);");
  if (
    !db
      .prepare("PRAGMA table_info(users)")
      .all()
      .some((column) => column.name === "email_verified_at")
  ) {
    db.exec(
      "BEGIN IMMEDIATE; ALTER TABLE users ADD COLUMN email_verified_at TEXT; DELETE FROM sessions; COMMIT;",
    );
  }
  if (
    !db
      .prepare("PRAGMA table_info(dates)")
      .all()
      .some((column) => column.name === "schedule_revision")
  )
    db.exec(
      "ALTER TABLE dates ADD COLUMN schedule_revision INTEGER NOT NULL DEFAULT 0",
    );
  if (
    !db
      .prepare("PRAGMA table_info(meal_state)")
      .all()
      .some((column) => column.name === "revision")
  )
    db.exec(
      "ALTER TABLE meal_state ADD COLUMN revision INTEGER NOT NULL DEFAULT 0",
    );
  addColumn(db, "dates", "series_id", "TEXT");
  addColumn(db, "meals", "starts_at", "TEXT");
  addColumn(db, "checkins", "created_at", "TEXT");
  addColumn(db, "workouts", "note", "TEXT");
  addColumn(db, "workouts", "started_at", "TEXT");
  addColumn(db, "encouragements", "edited_at", "TEXT");
  // Unknown for older entries. Orders the shared feed within a day.
  if (
    !db
      .prepare("PRAGMA table_info(workouts)")
      .all()
      .some((column) => column.name === "created_at")
  )
    db.exec("ALTER TABLE workouts ADD COLUMN created_at TEXT");
  // Preserve existing pair goals; newly created pairs explicitly start without one.
  const pairColumns = db.prepare("PRAGMA table_info(pairs)").all();
  if (!pairColumns.some((column) => column.name === "goal_enabled"))
    db.exec(
      "ALTER TABLE pairs ADD COLUMN goal_enabled INTEGER NOT NULL DEFAULT 1 CHECK(goal_enabled IN (0,1))",
    );
  if (!pairColumns.some((column) => column.name === "goal_updated_at"))
    db.exec("ALTER TABLE pairs ADD COLUMN goal_updated_at TEXT");
  if (
    db
      .prepare("PRAGMA table_info(weights)")
      .all()
      .some((column) => column.name === "kg")
  ) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(`
        ALTER TABLE weights RENAME TO weights_legacy;
        CREATE TABLE weights (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, grams INTEGER NOT NULL CHECK(grams BETWEEN 20000 AND 500000), date TEXT NOT NULL) STRICT;
        INSERT INTO weights(id,user_id,grams,date) SELECT id,user_id,ROUND(kg*1000),date FROM weights_legacy;
        DROP TABLE weights_legacy;
        CREATE INDEX weights_owner ON weights(user_id,date);
        COMMIT;
      `);
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}
