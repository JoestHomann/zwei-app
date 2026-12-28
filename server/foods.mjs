import { fail, number, text, validate } from "./validation.mjs";

const maxFoods = 1000;

export function migrateFoods(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS foods (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  energy REAL NOT NULL CHECK(energy BETWEEN 0 AND 900),
  protein REAL,
  sugar REAL,
  saturated REAL,
  salt REAL,
  grade TEXT,
  UNIQUE(user_id, code)
) STRICT;
`);
  const known = db.prepare("PRAGMA table_info(foods)").all();
  for (const column of ["carbs", "fat", "serving"])
    if (!known.some(({ name }) => name === column))
      db.exec(`ALTER TABLE foods ADD COLUMN ${column} REAL`);
}

const columns =
  "id,code,name,brand,energy,protein,carbs,sugar,fat,saturated,salt,grade,serving";
const optional = (value) =>
  value === undefined || value === null ? null : number(value, 0, 100, false);

function parseFood(value) {
  const code = value.code ?? null;
  validate(
    code === null || (typeof code === "string" && /^\d{8,14}$/.test(code)),
    "Enter the 8 to 14 digits below the barcode.",
  );
  const grade = value.grade ?? null;
  validate(grade === null || /^[a-e]$/.test(grade));
  return {
    code,
    name: text(value.name, 100),
    brand: value.brand ? text(value.brand, 120) : "",
    energy: number(value.energy, 0, 900, false),
    protein: optional(value.protein),
    carbs: optional(value.carbs),
    sugar: optional(value.sugar),
    fat: optional(value.fat),
    saturated: optional(value.saturated),
    salt: optional(value.salt),
    grade,
    // Grams of one portion, as printed on the package.
    serving:
      value.serving === undefined || value.serving === null
        ? null
        : number(value.serving, 0.1, 5000, false),
  };
}

// Saved products belong to one account and are never shared with a partner.
export function foodStore({ query, one, run, createOnce }) {
  return {
    list: (uid) =>
      query(
        `SELECT ${columns} FROM foods WHERE user_id=? ORDER BY name COLLATE NOCASE,id`,
        uid,
      ),
    save(uid, body) {
      const food = parseFood(body);
      const known =
        food.code &&
        one("SELECT id FROM foods WHERE user_id=? AND code=?", uid, food.code);
      if (known) {
        const { code, ...values } = food;
        run(
          `UPDATE foods SET ${Object.keys(values)
            .map((key) => `${key}=?`)
            .join(",")} WHERE id=?`,
          ...Object.values(values),
          known.id,
        );
        return;
      }
      if (
        one("SELECT count(*) AS n FROM foods WHERE user_id=?", uid).n >=
        maxFoods
      )
        fail(409, "You can save up to 1000 products. Remove some first.");
      createOnce("foods", body.id, { user_id: uid, ...food });
    },
    remove(uid, id) {
      if (!run("DELETE FROM foods WHERE id=? AND user_id=?", id, uid).changes)
        fail(404, "Product not found");
    },
  };
}
