import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/index.mjs";
import { verifyDeployment } from "../scripts/verify-deployment.mjs";

test("production PWA verification checks install assets and protected endpoints", async (t) => {
  const server = createApp({
    dbPath: ":memory:",
    production: true,
    origin: "https://zwei.example.invalid",
    sendMail: () => {},
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  assert.deepEqual(await verifyDeployment(origin, { allowLoopback: true }), {
    registrationEnabled: false,
  });
  await assert.rejects(verifyDeployment(origin), /exact HTTPS origin/);
});

test("a local development server does not pass as a production deployment", async (t) => {
  const server = createApp({
    dbPath: ":memory:",
    mailOrigin: "http://127.0.0.1:4173",
    sendMail: () => {},
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await assert.rejects(
    verifyDeployment(`http://127.0.0.1:${server.address().port}`, {
      allowLoopback: true,
    }),
    /security headers/,
  );
});

test("only an explicitly trusted proxy can supply a client address for authentication limits", async (t) => {
  for (const trustProxy of [false, true]) {
    const origin = "https://zwei.example.invalid";
    const server = createApp({
      dbPath: ":memory:",
      production: true,
      origin,
      trustProxy,
      sendMail: () => {},
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const login = async (address) => {
      const response = await fetch(
        `http://127.0.0.1:${server.address().port}/api/login`,
        {
          method: "POST",
          headers: {
            origin,
            "content-type": "application/json",
            "x-zwei-client-ip": address,
          },
          body: "{}",
        },
      );
      await response.arrayBuffer();
      return response.status;
    };
    for (let i = 0; i < 20; i++) assert.equal(await login("192.0.2.1"), 400);
    assert.equal(await login("192.0.2.1"), 429);
    assert.equal(await login("192.0.2.2"), trustProxy ? 400 : 429);
  }
});
