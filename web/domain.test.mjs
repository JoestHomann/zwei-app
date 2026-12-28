import { test } from "node:test";
import assert from "node:assert/strict";
import {
  escape,
  weeklyMinutes,
  activityTrend,
  dateState,
  localDay,
  asDay,
  percent,
  goalPercentage,
  activityRoute,
  routeHash,
  safeTab,
  scheduleTimes,
  localInstant,
  smoothedWeights,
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
test("workout date times reflect the actual instant and daylight saving offsets", () => {
  const winter = scheduleTimes(
    "2026-01-15T23:30:00.000Z",
    "Asia/Tokyo",
    "Europe/Berlin",
  );
  assert.match(winter.local, /16 Jan 2026.*00:30.*GMT\+1/);
  assert.match(winter.partner, /16 Jan 2026.*08:30.*GMT\+9/);
  const summer = scheduleTimes(
    "2026-07-15T12:00:00.000Z",
    "America/New_York",
    "Europe/Berlin",
  );
  assert.match(summer.local, /14:00.*GMT\+2/);
  assert.match(summer.partner, /08:00.*GMT-4/);
  assert.equal(
    scheduleTimes("2026-07-15T12:00:00.000Z", "Europe/Berlin", "Europe/Berlin")
      .partner,
    null,
  );
});
test("local date input rejects missing wall times and preserves repeated time edits", () => {
  const previous = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    assert.equal(localInstant("2026-03-08T02:30"), null);
    assert.equal(localInstant("2026-03-08T03:30"), "2026-03-08T07:30:00.000Z");
    assert.equal(
      localInstant("2026-11-01T01:30", "2026-11-01T06:30:00.000Z"),
      "2026-11-01T06:30:00.000Z",
    );
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
test("percent bounded and safe routes", () => {
  assert.equal(percent(200, 100), 100);
  assert.equal(goalPercentage(200, 100), 200);
  assert.equal(percent(2, 0), 0);
  assert.equal(safeTab("#x"), "today");
  assert.equal(safeTab("#together"), "plan");
  assert.equal(safeTab("#activities/a%20b"), "profile");
  assert.equal(safeTab("#activity"), "activity");
  assert.equal(activityRoute(routeHash("a b")).id, "a%20b");
  assert.equal(activityRoute(routeHash()).id, null);
  assert.equal(activityRoute("#activity"), null);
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
test("workout dates stay current while they can still be completed", () => {
  const now = Date.parse("2026-12-27T12:00:00Z");
  const at = (hours, status) =>
    dateState(
      {
        date: new Date(now + hours * 3600000).toISOString(),
        minutes: 30,
        status,
      },
      now,
    );
  assert.equal(at(1, "proposed"), "upcoming");
  assert.equal(at(-0.25, "proposed"), "current");
  assert.equal(at(-1, "proposed"), "past");
  assert.equal(at(-1, "accepted"), "current");
  assert.equal(at(-25, "accepted"), "past");
});
test("the weight trend smooths entries by elapsed time in chronological order", () => {
  const trend = smoothedWeights([
    { date: "2026-12-15", kg: 78 },
    { date: "2026-12-01", kg: 80 },
    { date: "2026-12-08", kg: 78 },
    { date: "2026-12-16", kg: "invalid" },
  ]);
  assert.deepEqual(
    trend.map((w) => [w.date, w.kg, w.trend]),
    [
      ["2026-12-01", 80, 80],
      ["2026-12-08", 78, 79],
      ["2026-12-15", 78, 78.5],
    ],
  );
  assert.deepEqual(smoothedWeights([]), []);
});
