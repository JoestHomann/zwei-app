import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, request } from "../web/api.mjs";

test("a failed recovery connection is reported without retrying the request", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Network connection interrupted");
  });

  await assert.rejects(
    request("/recover", {
      method: "POST",
      body: { email: "test@example.invalid" },
    }),
    (error) =>
      error instanceof ApiError &&
      error.status === 0 &&
      /Could not reach ZWEI/.test(error.message) &&
      /not repeated automatically/.test(error.message),
  );
  assert.equal(fetch.mock.callCount(), 1);
});
