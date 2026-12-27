import { test } from "node:test";
import assert from "node:assert/strict";
import { createSessionBinding, deviceActorKey } from "./session.mjs";

function storage() {
  const values = new Map();
  return () => ({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  });
}
test("an explicit remembered sign-in survives a fresh standalone app session", () => {
  const device = storage();
  const original = createSessionBinding(storage(), device);
  original.signIn("account-a", true);
  const resumed = createSessionBinding(storage(), device);
  assert.equal(resumed.actor(), "account-a");
  assert.equal(resumed.locked(), false);
  resumed.lock();
  assert.equal(device().getItem(deviceActorKey), null);
  assert.equal(createSessionBinding(storage(), device).actor(), null);
});

test("session-only sign-in and explicit lock respect stale tab account boundaries", () => {
  const device = storage(),
    session = storage();
  const first = createSessionBinding(session, device);
  first.signIn("account-a", false);
  assert.equal(createSessionBinding(storage(), device).actor(), null);
  assert.equal(createSessionBinding(session, device).actor(), "account-a");
  const second = createSessionBinding(storage(), device);
  second.signIn("account-b", true);
  first.lock();
  assert.equal(device().getItem(deviceActorKey), "account-b");
  assert.equal(createSessionBinding(session, device).locked(), true);
  assert.equal(createSessionBinding(storage(), device).actor(), "account-b");
});

test("denied browser storage still supports an isolated in-memory session", () => {
  const unavailable = () => {
    throw new Error("Unavailable");
  };
  const binding = createSessionBinding(unavailable, unavailable);
  binding.signIn("account-a", true);
  assert.equal(binding.actor(), "account-a");
  binding.lock();
  assert.equal(binding.locked(), true);
});
