import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../server/store.mjs";
import { localDay } from "../web/domain.mjs";
import { firstOpenStep, setup, setupSteps } from "../web/setup.mjs";

const account = (changes = {}, me = {}) => ({
  me: { id: "a", name: "A", setupComplete: false, ...me },
  pair: null,
  weights: [],
  nutritionGoal: { energy: null },
  caloriePlan: null,
  ...changes,
});
const pair = { id: "p", partner: { id: "b", name: "<b>Sam</b>" } };

test("setup resumes at the first step without a value", () => {
  assert.equal(setupSteps, 5);
  assert.equal(firstOpenStep(account()), 0);
  assert.equal(firstOpenStep(account({}, { personalGoalMinutes: 120 })), 1);
  const weighed = { personalGoalMinutes: 120, weightGoalKg: 70 };
  assert.equal(firstOpenStep(account({}, weighed)), 2);
  const limited = { nutritionGoal: { energy: 1900 } };
  assert.equal(firstOpenStep(account(limited, weighed)), 3);
  const placed = { ...weighed, timeZone: "Europe/Berlin" };
  assert.equal(firstOpenStep(account(limited, placed)), 4);
  assert.equal(firstOpenStep(account({ ...limited, pair }, placed)), 4);
});
test("every setup step can be passed and shows one main action", () => {
  for (let i = 0; i < setupSteps; i++) {
    const html = setup(account(), i);
    assert.match(html, new RegExp(`Step ${i + 1} of 5`));
    assert.equal(html.match(/class="primary/g).length, 1);
    assert.match(html, /data-action="finish-setup"/);
    assert.equal(html.includes('data-action="setup-back"'), i > 0);
    assert.equal(html.includes('data-action="setup-next"'), i < 4);
  }
  const goal = setup(account(), 0);
  assert.match(goal, /name="minutes"[^>]*value=""/);
});
test("the weight step fills in today's entry only and stays private", () => {
  const today = account({ weights: [{ kg: 72.4, date: localDay() }] });
  assert.match(setup(today, 1), /name="kg"[^>]*value="72.4"/);
  const earlier = setup(
    account({ weights: [{ kg: 72.4, date: "2026-01-05" }] }),
    1,
  );
  assert.match(earlier, /name="kg"[^>]*value=""/);
  assert.match(earlier, /Last entry: 72.4 kg on 5 Jan/);
  assert.match(earlier, /never your partner/);
});
test("a connected partner completes the last step with an escaped name", () => {
  const html = setup(account({ pair }), 4);
  assert.match(html, /connected with &lt;b&gt;Sam/);
  assert.doesNotMatch(html, /data-form="join"/);
});
test("setup is part of the offline app shell", () => {
  const worker = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  assert.ok(worker.includes('"/setup.mjs"'));
});
test("the weight step saves both values together without duplicates", () => {
  const dir = mkdtempSync(join(tmpdir(), "zwei-setup-"));
  const store = openStore(join(dir, "setup.sqlite"));
  try {
    const register = (name) => {
      const password = "Test-password-123";
      const email = `${name}@example.invalid`;
      const { token } = store.register({ name, email, password });
      store.verifyEmail({ token, password });
      return store.authenticate(store.login({ email, password }).token);
    };
    const a = register("a");
    const b = register("b");
    const date = new Date().toISOString().slice(0, 10);
    const save = (uid, body) =>
      store.mutate(uid, uid, "none", "/api/setup/weight", "POST", body);
    save(b, { kg: 60, goalKg: null, date });
    save(a, { kg: 27.4, goalKg: 70, date });
    save(a, { kg: 72.4, goalKg: 70, date });
    save(a, { kg: 72.4, goalKg: 70, date });
    const view = store.dashboard(a);
    assert.deepEqual(
      view.weights.map((w) => [w.kg, w.date]),
      [[72.4, date]],
    );
    assert.equal(view.me.weightGoalKg, 70);
    assert.equal(store.dashboard(b).weights[0].kg, 60);
    // An invalid goal must not leave a saved weight behind.
    for (const body of [
      { kg: 80, goalKg: 5, date },
      { kg: 80, date },
      { kg: "80", goalKg: null, date },
      { kg: 80, goalKg: null, date: "2099-01-01" },
    ])
      assert.throws(() => save(a, body), { status: 400 });
    assert.equal(store.dashboard(a).weights[0].kg, 72.4);
    save(a, { kg: null, goalKg: null, date });
    assert.equal(store.dashboard(a).weights.length, 1);
    assert.equal(store.dashboard(a).me.weightGoalKg, null);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
