import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { testAccounts } from "../scripts/test-accounts.mjs";
import { createApp } from "../server/index.mjs";

const root = join(import.meta.dirname, "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const preview = join(root, "scripts/qa-preview.mjs");

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

async function startPreview(t, ...extra) {
  const port = await freePort();
  const child = spawn(
    process.execPath,
    [preview, "--port", String(port), ...extra],
    {
      cwd: root,
      env: { ...process.env, NODE_ENV: "test", AGENTATION_STORE: "memory" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode) return;
    const exited = new Promise((resolve) => child.once("exit", resolve));
    child.kill();
    await exited;
  });
  let log = "";
  child.stderr.on("data", (chunk) => (log += chunk));
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (chunk) => {
      log += chunk;
      if (log.includes("Local test inbox")) resolve();
    });
    child.once("exit", () => reject(new Error(`Preview stopped: ${log}`)));
  });
  return `http://127.0.0.1:${port}`;
}

test("the preview serves the toolbar and an MCP client can read and resolve its annotations", async (t) => {
  const feedbackPort = await freePort();
  const origin = await startPreview(t, "--feedback-port", String(feedbackPort));
  for (const path of ["/", "/index.html"]) {
    const page = await fetch(origin + path);
    const html = await page.text();
    assert.equal(html.split('src="/__qa-agentation.js"').length, 2);
    assert.equal(
      Number(page.headers.get("content-length")),
      Buffer.byteLength(html),
    );
    assert.match(
      page.headers.get("content-security-policy"),
      /script-src 'self';/,
    );
  }
  const script = await fetch(`${origin}/__qa-agentation.js`);
  assert.equal(script.status, 200);
  assert.match(await script.text(), /agentation-toolbar/);

  const post = async (path, body) => {
    const response = await fetch(`${origin}/__qa-agentation${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify(body),
    });
    assert.ok(response.ok, `${path}: ${response.status}`);
    return response.json();
  };
  const session = await post("/sessions", { url: `${origin}/#today` });
  const annotation = await post(`/sessions/${session.id}/annotations`, {
    comment: "Synthetic test annotation",
    element: "h1",
    elementPath: "#main > .heading > h1",
    x: 10,
    y: 20,
    timestamp: 1,
  });

  // Start the server exactly as .mcp.json does, pointed at this test's port.
  const config = JSON.parse(read(".mcp.json")).mcpServers.agentation;
  const client = new Client({ name: "zwei-test", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: config.args.map((arg) =>
        arg.replace("127.0.0.1:4747", `127.0.0.1:${feedbackPort}`),
      ),
      cwd: root,
      stderr: "ignore",
    }),
  );
  t.after(() => client.close());
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, JSON.stringify(result.content));
    return JSON.parse(result.content[0].text);
  };
  const pending = await call("agentation_get_all_pending");
  assert.equal(pending.count, 1);
  assert.equal(pending.annotations[0].comment, "Synthetic test annotation");
  await call("agentation_resolve", {
    annotationId: annotation.id,
    summary: "Verified by the automated test",
  });
  assert.equal((await call("agentation_get_all_pending")).count, 0);
});

test("the preview offers two connected test accounts with sample data", async (t) => {
  const origin = await startPreview(t, "--no-feedback");
  const frame = await (await fetch(`${origin}/__qa-mobile.html`)).text();
  const [alex, sam] = testAccounts;
  const views = [];
  for (const { email, password } of [alex, sam]) {
    assert.ok(frame.includes(email) && frame.includes(password));
    const login = await fetch(`${origin}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const view = await fetch(`${origin}/api/dashboard`, {
      headers: { cookie },
    });
    views.push(await view.json());
  }
  assert.equal(views[0].pair.partner.name, sam.name);
  assert.equal(views[1].pair.partner.name, alex.name);
  assert.ok(views[0].weights.length > 0);
  assert.equal(views[1].weights.length, 0);
  assert.equal(views[0].dates[0].status, "proposed");
});

test("the preview can run without the toolbar and refuses production mode", async (t) => {
  const origin = await startPreview(t, "--no-feedback");
  assert.doesNotMatch(await (await fetch(origin)).text(), /agentation/i);
  assert.equal((await fetch(`${origin}/__qa-agentation.js`)).status, 404);

  const production = spawnSync(process.execPath, [preview], {
    env: { ...process.env, NODE_ENV: "production" },
    encoding: "utf8",
    timeout: 10000,
  });
  assert.notEqual(production.status, 0);
  assert.match(production.stderr, /must not run in production/);
});

test("the production app and image never contain the feedback tool", async (t) => {
  for (const dir of ["server", "web"])
    for (const entry of readdirSync(join(root, dir), {
      recursive: true,
      withFileTypes: true,
    }))
      if (entry.isFile() && /\.(mjs|js|css|html|json)$/.test(entry.name))
        assert.doesNotMatch(
          readFileSync(join(entry.parentPath, entry.name), "utf8"),
          /agentation|from "react/i,
          entry.name,
        );
  const { dependencies } = JSON.parse(read("package.json"));
  assert.deepEqual(Object.keys(dependencies), ["nodemailer"]);
  const { packages } = JSON.parse(read("package-lock.json"));
  for (const name of ["agentation", "agentation-mcp", "react", "react-dom"])
    assert.equal(packages[`node_modules/${name}`].dev, true, name);
  assert.match(read("Dockerfile"), /npm ci --omit=dev/);
  for (const file of ["Dockerfile", ".dockerignore"])
    assert.doesNotMatch(read(file), /feedback|qa-preview|test-accounts/, file);

  const server = createApp({
    dbPath: ":memory:",
    production: true,
    origin: "https://zwei.example.invalid",
    sendMail: () => {},
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  assert.doesNotMatch(await (await fetch(origin)).text(), /agentation|__qa-/i);
  for (const path of ["/__qa-agentation.js", "/__qa-agentation/health"])
    assert.equal((await fetch(origin + path)).status, 404);
});
