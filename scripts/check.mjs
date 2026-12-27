import { readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const roots = ["server", "web", "scripts", "tests"];
function* walk(path) {
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) yield* walk(child);
    else if (/\.(m?js|cjs)$/.test(entry.name)) yield child;
  }
}
let total = 0;
for (const path of roots.flatMap((root) => Array.from(walk(root)))) {
  const result = spawnSync(process.execPath, ["--check", path], {
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(1);
  total++;
}
console.log(`Syntaxprüfung: ${total} Dateien erfolgreich.`);
