import { test } from "node:test";
import assert from "node:assert/strict";
import {
  escape,
  weeklyMinutes,
  activityTrend,
  localDay,
  asDay,
  percent,
  goalPercentage,
  safeTab,
} from "./domain.mjs";
test("untrusted display text is escaped", () =>
  assert.equal(
    escape('<img src=x onerror="x">'),
    "&lt;img src=x onerror=&quot;x&quot;&gt;",
  ));
test("only explicitly shared workouts enter couple goal", () => {
  const rows = [
    { ownerId: "a", minutes: 20, date: "2026-12-21", shared: true },
    { ownerId: "a", minutes: 17, date: "2026-12-22", shared: false },
    { ownerId: "b", minutes: 30, date: "2026-12-23", shared: true },
    { ownerId: "a", minutes: 5, date: "2026-12-20", shared: true },
  ];
  const date = new Date(2026, 11, 27, 12);
  assert.equal(weeklyMinutes(rows, { date, sharedOnly: true }), 50);
  assert.equal(weeklyMinutes(rows, { date, ownerId: "a" }), 37);
  assert.deepEqual(
    activityTrend(rows, { date, sharedOnly: true })
      .slice(-2)
      .map((x) => x.value),
    [5, 50],
  );
});
test("percent bounded and safe routes", () => {
  assert.equal(percent(200, 100), 100);
  assert.equal(goalPercentage(200, 100), 200);
  assert.equal(percent(2, 0), 0);
  assert.equal(safeTab("#x"), "today");
  assert.equal(localDay(new Date(2026, 11, 27)), "2026-12-27");
  assert.equal(asDay("2026-03-15"), "15 Mar");
});

test("connected days use unique civil dates within the current Monday–Sunday week", async () => {
  const { connectedWeek } = await import("./domain.mjs");
  const week = connectedWeek(
    ["2026-12-20", "2026-12-21", "2026-12-21", "2026-12-25", "2026-12-28"],
    new Date(2026, 11, 27, 12),
  );
  assert.equal(week.length, 7);
  assert.equal(week[0].day, "2026-12-21");
  assert.equal(week[6].day, "2026-12-27");
  assert.equal(week.filter((x) => x.connected).length, 2);
});
