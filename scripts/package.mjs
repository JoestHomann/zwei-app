import { createHash } from "node:crypto";
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
  copyFileSync,
} from "node:fs";
import { resolve, join, relative, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
const root = resolve(import.meta.dirname, "..");
const target = resolve(process.argv[2] ?? join(root, "..", "ZWEI-v0.1.0.zip"));
const dir = mkdtempSync(join(tmpdir(), "zwei-release-"));
const out = join(dir, "ZWEI");
const allowed = [
  "README.md",
  "LICENSE",
  "package.json",
  "package-lock.json",
  ".gitignore",
  ".dockerignore",
  "Dockerfile",
  "compose.yaml",
  "deploy",
  "server",
  "web",
  "scripts",
  "tests",
  "docs",
];
const excluded =
  /(^|\/)(?:\.env(?:\..*)?|node_modules|\.git|coverage|data|__qa[^/]*)(?:\/|$)|\.(?:sqlite|sqlite3|db)(?:$|[-.])|\.(?:zip|tgz)$/i;
const files = [];
function copy(path) {
  const rel = relative(root, path).split("\\").join("/");
  if (excluded.test(rel)) return;
  const from = path,
    to = join(out, rel);
  const entry = readdirSync(dirname(path), { withFileTypes: true }).find(
    (x) => x.name === path.slice(dirname(path).length + 1),
  );
  if (!entry || entry.isSymbolicLink()) return;
  if (entry.isDirectory()) {
    for (const child of readdirSync(path).sort()) copy(join(path, child));
  } else if (entry.isFile()) {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    files.push(rel);
  }
}
try {
  for (const name of allowed) copy(join(root, name));
  const manifest =
    files
      .sort()
      .map(
        (file) =>
          `${createHash("sha256")
            .update(readFileSync(join(out, file)))
            .digest("hex")}  ${file}`,
      )
      .join("\n") + "\n";
  writeFileSync(join(out, "MANIFEST.sha256"), manifest);
  // Use fresh archive rather than updating an existing zip that may contain old files.
  const fresh = join(dir, "fresh.zip");
  const zip = spawnSync("zip", ["-q", "-r", fresh, "ZWEI"], {
    cwd: dir,
    stdio: "inherit",
  });
  if (zip.status !== 0) throw new Error("zip failed");
  const test = spawnSync("unzip", ["-tq", fresh], { stdio: "inherit" });
  if (test.status !== 0) throw new Error("zip verification failed");
  copyFileSync(fresh, target);
  console.log(
    `${files.length} files, ${createHash("sha256").update(readFileSync(target)).digest("hex")}  ${target}`,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
