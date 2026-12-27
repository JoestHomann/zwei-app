import { number, validate } from "./validation.mjs";

// Encoded polylines per uninterrupted segment. The limit keeps a save within the
// request size limit; the client simplifies longer routes until they fit.
export const maxRouteLength = 12000;

export function migrateTracks(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS workout_tracks (
  workout_id TEXT PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE,
  seconds INTEGER NOT NULL CHECK(seconds BETWEEN 1 AND 86400),
  meters INTEGER NOT NULL CHECK(meters BETWEEN 0 AND 1000000),
  route TEXT
) STRICT;
`);
}

export function parseTrack(value) {
  if (value === undefined || value === null) return null;
  validate(typeof value === "object" && !Array.isArray(value));
  const route = value.route ?? [];
  validate(
    Array.isArray(route) &&
      route.length <= 200 &&
      route.every(
        (line) =>
          typeof line === "string" && line.length > 0 && /^[?-~]+$/.test(line),
      ) &&
      route.reduce((sum, line) => sum + line.length, 0) <= maxRouteLength,
    "The recorded route is invalid.",
  );
  return {
    seconds: number(value.seconds, 1, 86400),
    meters: number(value.meters, 0, 1000000),
    route: route.length ? JSON.stringify(route) : null,
  };
}
