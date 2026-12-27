import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/index.mjs";
import { createTileSource } from "../server/tiles.mjs";
import { seedTestAccounts, testAccounts } from "../scripts/test-accounts.mjs";
import { localDay } from "../web/domain.mjs";

const png = (headers = {}) =>
  new Response(Buffer.from("map"), {
    headers: { "content-type": "image/png", ...headers },
  });

test("recorded tracks are saved once, shared without their route and exported", async (t) => {
  const origin = "http://127.0.0.1:4173";
  const mail = [];
  const requested = [];
  const server = createApp({
    dbPath: ":memory:",
    origin,
    sendMail: (message) => mail.unshift(message),
    mapFetch: async (url, options) => {
      requested.push([url, options.headers]);
      return png();
    },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  await seedTestAccounts({
    url,
    origin,
    async takeMail(to) {
      for (;;) {
        const found = mail.find((message) => message.to === to);
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    },
  });
  const signIn = async ({ email, password }) => {
    const login = await fetch(`${url}/api/login`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const view = await fetch(`${url}/api/dashboard`, { headers: { cookie } });
    const { me, pair } = await view.json();
    const context = { "x-zwei-actor": me.id, "x-zwei-pair": pair.id };
    const get = (path) =>
      fetch(`${url}/api${path}`, { headers: { cookie, ...context } });
    const post = (path, body) =>
      fetch(`${url}/api${path}`, {
        method: "POST",
        headers: {
          origin,
          cookie,
          "content-type": "application/json",
          ...context,
        },
        body: JSON.stringify(body),
      });
    return { get, post };
  };
  const alex = await signIn(testAccounts[0]);
  const sam = await signIn(testAccounts[1]);
  const id = "c".repeat(32);
  const entry = {
    id,
    kind: "Running",
    minutes: 28,
    date: localDay(),
    shared: true,
    track: { seconds: 1650, meters: 5230, route: ["_p~iF~ps|U_ulLnnqC"] },
  };
  for (let attempt = 0; attempt < 2; attempt++)
    assert.equal((await alex.post("/workouts", entry)).status, 200);
  const find = async (person) =>
    (await (await person.get("/dashboard")).json()).workouts.filter(
      (w) => w.id === id,
    );
  const [own, ...duplicates] = await find(alex);
  assert.equal(duplicates.length, 0);
  assert.deepEqual([own.seconds, own.meters, own.hasRoute], [1650, 5230, 1]);
  const [shared] = await find(sam);
  assert.deepEqual([shared.seconds, shared.meters], [1650, 5230]);
  assert.ok(!("hasRoute" in shared) && !("route" in shared));

  assert.deepEqual(await (await alex.get(`/workouts/${id}/route`)).json(), {
    route: entry.track.route,
  });
  assert.equal((await sam.get(`/workouts/${id}/route`)).status, 404);
  assert.equal((await fetch(`${url}/api/workouts/${id}/route`)).status, 401);
  const { workouts } = await (await alex.get("/export")).json();
  const saved = workouts.find((w) => w.id === id);
  assert.deepEqual(
    { seconds: saved.seconds, meters: saved.meters, route: saved.route },
    entry.track,
  );
  assert.ok(!("seconds" in workouts.find((w) => w.id !== id)));

  for (const track of [
    { seconds: 0, meters: 1 },
    { seconds: 10, meters: -1 },
    { seconds: 10, meters: 1, route: ["<script>"] },
    { seconds: 10, meters: 1, route: ["a".repeat(12001)] },
    "track",
  ])
    assert.equal(
      (await alex.post("/workouts", { ...entry, id: "d".repeat(32), track }))
        .status,
      400,
    );

  assert.equal((await fetch(`${url}/api/map/16/35209/21493`)).status, 401);
  const tile = await alex.get("/map/16/35209/21493");
  assert.equal(tile.headers.get("content-type"), "image/png");
  assert.match(tile.headers.get("cache-control"), /private, max-age=604800/);
  assert.equal(requested.length, 1);
  assert.match(requested[0][1]["User-Agent"], /^ZWEI\//);
  assert.equal(requested[0][1].Referer, origin);
  assert.ok(!Object.keys(requested[0][1]).some((name) => /cookie/i.test(name)));
  for (const path of ["/map/19/1/1", "/map/2/4/0", "/map/2/0/9"])
    assert.equal((await alex.get(path)).status, 404);
});

test("map images are cached, revalidated after expiry and survive an outage", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  const answers = [
    () => png({ etag: '"one"', "cache-control": "max-age=60" }),
    () => new Response(null, { status: 304 }),
    () => new Response("busy", { status: 503 }),
  ];
  const seen = [];
  const tile = createTileSource({
    fetcher: async (_, { headers }) => {
      seen.push(headers["If-None-Match"]);
      return answers[seen.length - 1]();
    },
  });
  for (let i = 0; i < 3; i++)
    assert.equal((await tile("1", "0", "1")).toString(), "map");
  assert.equal(seen.length, 1);
  t.mock.timers.setTime(1e12 + 8 * 864e5);
  assert.equal((await tile("1", "0", "1")).toString(), "map");
  t.mock.timers.setTime(1e12 + 16 * 864e5);
  assert.equal((await tile("1", "0", "1")).toString(), "map");
  assert.deepEqual(seen, [undefined, '"one"', '"one"']);
});
