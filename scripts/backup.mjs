import { DatabaseSync, backup } from "node:sqlite";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  linkSync,
  rmSync,
  chmodSync,
} from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

export function verify(filename) {
  if (!existsSync(filename) || !lstatSync(filename).isFile())
    throw new Error("Database file is missing or is not a regular file.");
  const db = new DatabaseSync(filename, { readOnly: true });
  try {
    const result = db.prepare("PRAGMA integrity_check").all();
    if (result.length !== 1 || result[0].integrity_check !== "ok")
      throw new Error("SQLite integrity check failed.");
    if (db.prepare("PRAGMA foreign_key_check").all().length)
      throw new Error("Foreign key check failed.");
    if (
      !db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
        )
        .all().length
    )
      throw new Error("Empty database.");
  } finally {
    db.close();
  }
}

export async function makeBackup(source, target) {
  source = resolve(source);
  target = resolve(target);
  if (source === target)
    throw new Error("Source and target must be different.");
  const occupied = () =>
    ["", "-wal", "-shm", "-journal"].some((s) => {
      try {
        lstatSync(target + s);
        return true;
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
        return false;
      }
    });
  if (occupied())
    throw new Error("Target file or sidecar file already exists.");
  verify(source);
  const staging = mkdtempSync(join(dirname(target), ".zwei-backup-"));
  const staged = join(staging, "snapshot.sqlite");
  try {
    const db = new DatabaseSync(source, { readOnly: true });
    try {
      await backup(db, staged);
    } finally {
      db.close();
    }
    const output = new DatabaseSync(staged);
    try {
      output.exec("PRAGMA journal_mode=DELETE");
    } finally {
      output.close();
    }
    chmodSync(staged, 0o600);
    verify(staged);
    if (occupied()) throw new Error("The target was created in the meantime.");
    // Atomic no-overwrite publication, on the same filesystem.
    linkSync(staged, target);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [operation, source, target] = process.argv.slice(2);
  try {
    if (operation === "verify" && source && !target) verify(resolve(source));
    else if (operation === "backup" && source && target)
      await makeBackup(source, target);
    else
      throw new Error(
        "Usage: npm run backup -- verify FILE | backup SOURCE TARGET",
      );
    console.log("Verification successful.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
