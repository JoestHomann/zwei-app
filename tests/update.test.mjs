import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../server/index.mjs";
import { webVersion } from "../server/release.mjs";
import { createUpdateWatch } from "../web/update.mjs";
import { versionStatus } from "../web/views.mjs";

const web = fileURLToPath(new URL("../web/", import.meta.url));
async function copyOfWeb(t) {
  const dir = await mkdtemp(join(tmpdir(), "zwei-update-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(web, dir, { recursive: true });
  return dir;
}

test("the version changes with the served app but not with its tests", async (t) => {
  const dir = await copyOfWeb(t);
  const version = webVersion(dir);
  assert.match(version, /^[0-9a-f]{12}$/);
  await writeFile(join(dir, "domain.test.mjs"), "// changed");
  assert.equal(webVersion(dir), version);
  await writeFile(join(dir, "style.css"), "body{}");
  assert.notEqual(webVersion(dir), version);
});

test("the app shell, service worker and server report the same version", async (t) => {
  const dir = await copyOfWeb(t);
  const server = createApp({
    dbPath: ":memory:",
    mailOrigin: "http://127.0.0.1:4173",
    sendMail: () => {},
    webRoot: dir,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const get = (path) =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`);
  const seen = async () => {
    const { version } = await (await get("/api/health")).json();
    for (const path of ["/", "/index.html"])
      assert.ok(
        (await (await get(path)).text()).includes(
          `name="zwei-version" content="${version}"`,
        ),
      );
    const worker = await (await get("/sw.js")).text();
    assert.ok(worker.includes(`"zwei-shell-${version}"`));
    return version;
  };
  const before = await seen();
  await writeFile(join(dir, "style.css"), "body{}");
  assert.notEqual(await seen(), before);
  const photo = await get("/recipe-photos/banana-pancakes.webp");
  assert.equal(photo.headers.get("content-type"), "image/webp");
  assert.match(photo.headers.get("cache-control"), /max-age=604800/);
  assert.match((await get("/sw.js")).headers.get("cache-control"), /no-cache/);
});

test("every app module is stored for offline use", async () => {
  const worker = await readFile(join(web, "sw.js"), "utf8");
  const queue = ["app.mjs"];
  const modules = new Set(queue);
  while (queue.length) {
    const source = await readFile(join(web, queue.pop()), "utf8");
    for (const [, name] of source.matchAll(/from "\.\/([\w-]+\.mjs)"/g))
      if (!modules.has(name)) {
        modules.add(name);
        queue.push(name);
      }
  }
  for (const name of modules) assert.ok(worker.includes(`"/${name}"`), name);
});

const watch = (readVersion) =>
  createUpdateWatch({ running: "a", readVersion, retryDelay: 0 });

test("an update is offered only when the server delivers another version", async () => {
  let latest = "a";
  const updates = watch(async () => latest);
  assert.equal(await updates.check(), true);
  assert.equal(updates.state.status, "current");
  latest = "b";
  await updates.check();
  assert.equal(updates.state.status, "available");
  updates.dismiss();
  assert.equal(updates.state.dismissed, true);
  updates.remind();
  assert.equal(updates.state.dismissed, false);
});

test("an interrupted check is retried once and keeps an update already found", async () => {
  let failures = 1;
  const updates = watch(async () => {
    if (failures-- > 0) throw new Error("offline");
    return "b";
  });
  assert.equal(await updates.check(), true);
  assert.equal(updates.state.status, "available");
  failures = 2;
  assert.equal(await updates.check(), false);
  assert.equal(updates.state.status, "available");

  const offline = watch(async () => {
    throw new Error("offline");
  });
  assert.equal(await offline.check(), false);
  assert.equal(offline.state.status, "failed");
});

test("Profile offers the update or a manual check", () => {
  assert.match(
    versionStatus({ running: "a", status: "available" }),
    /data-action="update-app"/,
  );
  assert.match(
    versionStatus({ running: "a", status: "current" }),
    /latest version[\s\S]*data-action="update-check"/,
  );
});
