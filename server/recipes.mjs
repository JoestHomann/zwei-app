import { fail, validate } from "./validation.mjs";
import { now } from "./primitives.mjs";
import {
  defaultPreferences,
  diets,
  exclusions,
  likableFoods,
  recipeById,
} from "../web/recipes.mjs";

// What a person likes to cook. Suggestions are put together on the device from this and
// the person's own meals; none of it is ever part of what a partner receives.
export function migrateRecipes(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS recipe_tastes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id TEXT NOT NULL,
  liked INTEGER NOT NULL CHECK(liked IN (0,1)),
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id,recipe_id)
) STRICT;
CREATE TABLE IF NOT EXISTS food_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  diet TEXT NOT NULL,
  avoid TEXT NOT NULL,
  likes TEXT NOT NULL
) STRICT;
`);
}

export function recipeStore({ query, one, run }) {
  return {
    tastes: (uid) =>
      query(
        "SELECT recipe_id AS id,liked FROM recipe_tastes WHERE user_id=? ORDER BY created_at DESC,recipe_id",
        uid,
      ).map((row) => ({ ...row, liked: Boolean(row.liked) })),
    preferences(uid) {
      const row = one(
        "SELECT diet,avoid,likes FROM food_preferences WHERE user_id=?",
        uid,
      );
      return row
        ? {
            diet: row.diet,
            avoid: JSON.parse(row.avoid),
            likes: JSON.parse(row.likes),
          }
        : defaultPreferences;
    },
    // Null forgets an earlier rating.
    rate(uid, recipeId, liked) {
      if (!recipeById.has(recipeId)) fail(404, "Recipe not found");
      validate(liked === null || typeof liked === "boolean");
      if (liked === null)
        run(
          "DELETE FROM recipe_tastes WHERE user_id=? AND recipe_id=?",
          uid,
          recipeId,
        );
      else
        run(
          `INSERT INTO recipe_tastes VALUES(?,?,?,?)
           ON CONFLICT(user_id,recipe_id) DO UPDATE SET liked=excluded.liked,created_at=excluded.created_at`,
          uid,
          recipeId,
          Number(liked),
          now(),
        );
    },
    setPreferences(uid, { diet, avoid, likes }) {
      validate(typeof diet === "string" && Object.hasOwn(diets, diet));
      validate(
        Array.isArray(avoid) &&
          avoid.every(
            (part) =>
              typeof part === "string" && Object.hasOwn(exclusions, part),
          ),
      );
      validate(
        Array.isArray(likes) && likes.every((name) => likableFoods.has(name)),
      );
      run(
        `INSERT INTO food_preferences VALUES(?,?,?,?)
         ON CONFLICT(user_id) DO UPDATE SET diet=excluded.diet,avoid=excluded.avoid,likes=excluded.likes`,
        uid,
        diet,
        JSON.stringify([...new Set(avoid)]),
        JSON.stringify([...new Set(likes)]),
      );
    },
  };
}
