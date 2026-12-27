import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeTime,
  addPosition,
  decodeRoute,
  distance,
  encodeRoute,
  finishedTrack,
  formatDuration,
  formatKm,
  mapLayout,
  maxRouteLength,
  newRecording,
  pace,
  parseRecording,
  pause,
  resume,
} from "./track.mjs";

const start = (kind = "Running") =>
  newRecording({ id: "a".repeat(32), actorId: "me", kind, now: 0 });
// 0.0001 degrees of latitude are about 11 metres.
const at = (step, seconds, accuracy = 8) => ({
  lat: 52.5 + step * 0.0001,
  lng: 13.4,
  accuracy,
  time: seconds * 1000,
});

test("distance grows with plausible movement and ignores imprecise, idle and jumping positions", () => {
  const run = start();
  assert.ok(addPosition(run, at(0, 0)));
  assert.ok(addPosition(run, at(1, 4)));
  assert.ok(Math.abs(run.meters - 11.1) < 0.2);
  assert.equal(addPosition(run, at(3, 8, 90)), false);
  assert.equal(addPosition(run, at(1.1, 9)), false);
  assert.equal(addPosition(run, at(500, 10)), false);
  assert.ok(addPosition(run, at(2, 12)));
  assert.ok(Math.abs(run.meters - 22.2) < 0.3);
  assert.equal(run.segments.length, 1);
});
test("a lasting jump starts a new segment without counting the gap", () => {
  const run = start();
  addPosition(run, at(0, 0));
  for (const second of [1, 2, 3])
    assert.equal(addPosition(run, at(500, second)), false);
  assert.ok(addPosition(run, at(500, 4)));
  assert.equal(run.meters, 0);
  assert.equal(run.segments.length, 2);
});
test("pauses stop time and distance and split the route", () => {
  const run = start();
  addPosition(run, at(0, 0));
  addPosition(run, at(1, 10));
  pause(run, 20000);
  assert.equal(activeTime(run, 90000), 20000);
  assert.equal(addPosition(run, at(5, 60)), false);
  resume(run, 100000);
  addPosition(run, at(20, 101));
  assert.equal(activeTime(run, 105000), 25000);
  assert.ok(run.meters < 12);
  assert.equal(run.segments.length, 2);
});
test("an interrupted recording continues only for its own account", () => {
  const run = start();
  addPosition(run, at(0, 0));
  const stored = JSON.stringify(run);
  assert.equal(parseRecording(stored, "me").segments[0].length, 1);
  assert.equal(activeTime(parseRecording(stored, "me"), 60000), 60000);
  assert.equal(parseRecording(stored, "someone else"), null);
  assert.equal(parseRecording("{broken", "me"), null);
  assert.equal(parseRecording(null, "me"), null);
});
test("routes survive encoding and long ones are simplified to fit one request", () => {
  assert.equal(
    encodeRoute([
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ]),
    "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
  );
  const points = [
    [52.5, 13.4],
    [-33.86, 151.21],
  ];
  assert.deepEqual(decodeRoute(encodeRoute(points)), points);

  const ride = start("Cycling");
  for (let i = 0; i < 20000; i++)
    ride.segments[0].push([
      52 + i * 0.0001,
      13 + Math.sin(i / 3) * 0.001,
      i * 1000,
    ]);
  ride.meters = 250000.4;
  pause(ride, 9000000, "finished");
  const { minutes, track } = finishedTrack(ride);
  assert.equal(minutes, 150);
  assert.equal(track.meters, 250000);
  const length = track.route.reduce((sum, line) => sum + line.length, 0);
  assert.ok(length > 0 && length <= maxRouteLength);
  const decoded = decodeRoute(track.route[0]);
  assert.ok(distance(decoded[0], ride.segments[0][0]) < 2);
  assert.ok(distance(decoded.at(-1), ride.segments[0].at(-1)) < 2);
});
test("time, distance and pace are formatted for the activity", () => {
  assert.equal(formatDuration(65), "01:05");
  assert.equal(formatDuration(3725), "1:02:05");
  assert.equal(formatKm(5238), "5.23");
  assert.deepEqual(pace("Running", 5000, 1500), {
    value: "05:00",
    unit: "/km",
  });
  assert.deepEqual(pace("Cycling", 10000, 1800), {
    value: "20.0",
    unit: "km/h",
  });
  assert.equal(pace("Running", 10, 5), null);
});
test("the map covers its frame and fits the whole route", () => {
  const route = [
    [
      [52.5, 13.4],
      [52.52, 13.45],
    ],
  ];
  const { tiles, lines } = mapLayout(route, { width: 350, height: 220 });
  for (const [x, y] of lines[0])
    assert.ok(x >= 20 && x <= 330 && y >= 20 && y <= 200);
  assert.ok(Math.min(...tiles.map((tile) => tile.left)) <= 0);
  assert.ok(Math.max(...tiles.map((tile) => tile.left)) + 256 >= 350);
  assert.ok(tiles.length <= 6);
  const live = mapLayout(route, {
    width: 350,
    height: 220,
    center: route[0][1],
  });
  assert.deepEqual(live.lines[0][1], [175, 110]);
  assert.equal(mapLayout([[]], { width: 350, height: 220 }), null);
});
