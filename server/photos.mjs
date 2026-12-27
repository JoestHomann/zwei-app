import { fail, validate } from "./validation.mjs";
import { id } from "./primitives.mjs";

// Length of a JPEG data URL, about 1.1 MB of image data.
export const maxPhotoLength = 1500000;

export function migratePhotos(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data BLOB NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS photos_owner ON photos(user_id);
`);
}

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
// as an entry that uses it is shared with the current pair.
export function photoStore({ one, run }) {
  return {
    add(uid, data) {
      const photoId = id();
      run("INSERT INTO photos VALUES(?,?,?)", photoId, uid, data);
      return photoId;
    },
    remove(uid, photoId) {
      run("DELETE FROM photos WHERE id=? AND user_id=?", photoId, uid);
    },
    read(uid, pairId, photoId) {
      const row = one(
        `SELECT data FROM photos WHERE id=? AND (user_id=? OR EXISTS(
           SELECT 1 FROM meal_posts WHERE photo_id=photos.id AND pair_id=?))`,
        photoId,
        uid,
        pairId,
      );
      if (!row) fail(404, "Photo not found");
      return row.data;
    },
  };
}
