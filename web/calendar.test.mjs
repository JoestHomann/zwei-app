import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarEvent } from "./calendar.mjs";
test("calendar export has UTC time, UTF-8 byte folding and no participants", () => {
  const ics = calendarEvent(
    {
      id: "test-id",
      status: "accepted",
      date: "2026-12-28T17:00:00Z",
      minutes: 20,
      title: "Running, " + "🚲".repeat(35) + ";\nFake: test",
    },
    new Date("2026-12-27T00:00:00Z"),
  );
  assert.match(ics, /DTSTART:20261228T170000Z\r\nDTEND:20261228T172000Z/);
  assert.match(ics, /SUMMARY:Running\\,/);
  assert.ok(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
  assert.doesNotMatch(ics, /\r\n(?:ATTENDEE|ORGANIZER|Fake):/);
  assert.throws(() => calendarEvent({ status: "proposed" }));
});
