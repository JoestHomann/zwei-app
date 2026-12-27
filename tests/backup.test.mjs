import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeBackup, verify } from "../scripts/backup.mjs";

test("online backup is a separate verified snapshot; no overwrite", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-backup-test-"));
  const source = join(dir, "source.sqlite"),
    target = join(dir, "target.sqlite");
  const db = new DatabaseSync(source);
  try {
    db.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE a (id INTEGER PRIMARY KEY, word TEXT); INSERT INTO a VALUES (1,'synthetic')",
    );
    await makeBackup(source, target);
    db.exec("INSERT INTO a VALUES (2,'new')");
    verify(target);
    const copy = new DatabaseSync(target, { readOnly: true });
    try {
      assert.equal(copy.prepare("SELECT count(*) AS n FROM a").get().n, 1);
    } finally {
      copy.close();
    }
    await assert.rejects(makeBackup(source, target), /already exists/);
    await assert.rejects(makeBackup(source, source), /different/);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
