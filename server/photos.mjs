import { fail, validate } from "./validation.mjs";
import { id } from "./primitives.mjs";

// Length of a JPEG data URL, about 1.1 MB of image data.
export const maxPhotoLength = 1500000;
// Thousands of photos per account, but not enough to fill the disk of the server.
const maxStorage = 1e9;
// Photos one person can add to one activity.
export const maxWorkoutPhotos = 10;
export const workoutPhotoPath =
  /^\/api\/workouts\/([\w-]{1,80})\/photos(?:\/([\w-]{1,80}))?$/;
export const profilePhotoPath = "/api/profile/photo";

export function migratePhotos(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data BLOB NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS photos_owner ON photos(user_id);
CREATE TABLE IF NOT EXISTS workout_photos (
  workout_id TEXT PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE,
  photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS workout_photos_photo ON workout_photos(photo_id);
-- Further photos of an activity. The first one stays in workout_photos, which older
-- releases read, so they can still be restored.
CREATE TABLE IF NOT EXISTS workout_more_photos (
  photo_id TEXT PRIMARY KEY REFERENCES photos(id) ON DELETE CASCADE,
  workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS workout_more_photos_workout ON workout_more_photos(workout_id);
CREATE TRIGGER IF NOT EXISTS workout_more_photo_removed AFTER DELETE ON workout_more_photos
BEGIN DELETE FROM photos WHERE id=OLD.photo_id; END;
CREATE TABLE IF NOT EXISTS message_photos (
  message_id TEXT PRIMARY KEY REFERENCES encouragements(id) ON DELETE CASCADE,
  photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS message_photos_photo ON message_photos(photo_id);
CREATE TABLE IF NOT EXISTS profile_photos (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS profile_photos_photo ON profile_photos(photo_id);
-- A photo sent as a message has no other place in the app, so it ends with the message,
-- also when the pair disconnects.
CREATE TRIGGER IF NOT EXISTS message_photo_removed AFTER DELETE ON message_photos
BEGIN DELETE FROM photos WHERE id=OLD.photo_id; END;
`);
}

// Requests that can carry a photo and therefore need a larger size limit.
export const acceptsPhoto = (path) =>
  /^\/api\/meal-posts(?:\/[\w-]{1,80})?$/.test(path) ||
  path === "/api/encouragements" ||
  path === profilePhotoPath ||
  workoutPhotoPath.test(path);

export function validatePhoto(image, message = "This photo cannot be used.") {
  validate(
    typeof image === "string" &&
      image.length <= maxPhotoLength &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image),
    message,
  );
  return image;
}

export function parsePhoto(image) {
  if (image === undefined || image === null) return null;
  const data = Buffer.from(
    validatePhoto(image).slice(image.indexOf(",") + 1),
    "base64",
  );
  validate(
    data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff,
    "This photo cannot be used.",
  );
  return data;
}

// A photo has no sharing state of its own. It is visible to a partner exactly as long
// as an entry that uses it is shared with the current pair. A profile picture is visible
// to the current partner, like the name.
const workoutPhotos =
  "(SELECT workout_id,photo_id FROM workout_photos UNION ALL SELECT workout_id,photo_id FROM workout_more_photos)";
export function photoStore({ query, one, run, limit = maxStorage }) {
  const add = (uid, data) => {
    const used = one(
      "SELECT COALESCE(SUM(length(data)),0) AS bytes FROM photos WHERE user_id=?",
      uid,
    ).bytes;
    if (used + data.length > limit)
      fail(409, "Your photo storage is full. Remove some photos first.");
    const photoId = id();
    run("INSERT INTO photos VALUES(?,?,?)", photoId, uid, data);
    return photoId;
  };
  const ownWorkout = (uid, workoutId) => {
    if (
      !one("SELECT id FROM workouts WHERE id=? AND user_id=?", workoutId, uid)
    )
      fail(404, "Entry not found");
  };
  return {
    add,
    remove(uid, photoId) {
      run("DELETE FROM photos WHERE id=? AND user_id=?", photoId, uid);
    },
    addToMessage(uid, messageId, data) {
      run("INSERT INTO message_photos VALUES(?,?)", messageId, add(uid, data));
    },
    // The photo IDs of all activities a person can see, in the order they were added.
    ofWorkouts(uid, pairId) {
      const ids = new Map();
      for (const { workoutId, photoId } of query(
        `SELECT workout_id AS workoutId,photo_id AS photoId FROM ${workoutPhotos}
         JOIN photos ON photos.id=photo_id JOIN workouts ON workouts.id=workout_id
         WHERE workouts.user_id=? OR pair_id=? ORDER BY photos.rowid`,
        uid,
        pairId,
      ))
        ids.set(workoutId, [...(ids.get(workoutId) ?? []), photoId]);
      return ids;
    },
    // Returns whether the photo is new. Sending it again after a lost response adds
    // nothing.
    addToWorkout(uid, workoutId, data) {
      ownWorkout(uid, workoutId);
      const known = one(
        `SELECT COUNT(*) AS n,COALESCE(MAX(data=?),0) AS same FROM ${workoutPhotos} JOIN photos ON photos.id=photo_id WHERE workout_id=?`,
        data,
        workoutId,
      );
      if (known.same) return false;
      if (known.n >= maxWorkoutPhotos)
        fail(
          409,
          `You can add up to ${maxWorkoutPhotos} photos to an activity.`,
        );
      const photoId = add(uid, data);
      if (one("SELECT 1 FROM workout_photos WHERE workout_id=?", workoutId))
        run("INSERT INTO workout_more_photos VALUES(?,?)", photoId, workoutId);
      else run("INSERT INTO workout_photos VALUES(?,?)", workoutId, photoId);
      return true;
    },
    // Removes one photo of an own activity, or all of them.
    removeFromWorkout(uid, workoutId, photoId = null) {
      ownWorkout(uid, workoutId);
      const { changes } = run(
        `DELETE FROM photos WHERE id IN (SELECT photo_id FROM ${workoutPhotos} WHERE workout_id=? AND (? IS NULL OR photo_id=?))`,
        workoutId,
        photoId,
        photoId,
      );
      if (photoId && !changes) fail(404, "Photo not found");
    },
    // Replaces the own profile picture. Without data it is only removed.
    setForProfile(uid, data) {
      run(
        "DELETE FROM photos WHERE id IN (SELECT photo_id FROM profile_photos WHERE user_id=?)",
        uid,
      );
      if (data)
        run("INSERT INTO profile_photos VALUES(?,?)", uid, add(uid, data));
    },
    read(uid, pairId, photoId) {
      const row = one(
        `SELECT data FROM photos WHERE id=? AND (user_id=? OR EXISTS(
           SELECT 1 FROM meal_posts WHERE photo_id=photos.id AND pair_id=?) OR EXISTS(
           SELECT 1 FROM ${workoutPhotos} JOIN workouts ON workouts.id=workout_id
           WHERE photo_id=photos.id AND pair_id=?) OR EXISTS(
           SELECT 1 FROM message_photos JOIN encouragements ON encouragements.id=message_id
           WHERE photo_id=photos.id AND pair_id=?) OR EXISTS(
           SELECT 1 FROM profile_photos JOIN members USING(user_id)
           WHERE photo_id=photos.id AND pair_id=?))`,
        photoId,
        uid,
        pairId,
        pairId,
        pairId,
        pairId,
      );
      if (!row) fail(404, "Photo not found");
      return row.data;
    },
  };
}
