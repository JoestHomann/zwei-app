import { test } from "node:test";
import assert from "node:assert/strict";
import { readGpx } from "./gpx.mjs";
import { finishedTrack, parseRecording } from "./track.mjs";

const who = { id: "a".repeat(32), actorId: "me" };
const start = Date.parse("2026-12-20T07:00:00Z");
// 0.0001 degrees of latitude are about 11 metres.
const point = (step, seconds) =>
  `<trkpt lat="${(52.5 + step * 0.0001).toFixed(7)}" lon="13.4000000">
    <ele>34.2</ele>
    <time>${new Date(start + seconds * 1000).toISOString().replace(".000", "")}</time>
    <extensions><gpxtpx:hr>150</gpxtpx:hr></extensions>
   </trkpt>`;
const file = (segments, type = "<type>running</type>") =>
  `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="StravaGPX" version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
 <metadata><time>2026-12-20T07:00:00Z</time></metadata>
 <trk><name>Morning Run</name>${type}${segments.map((points) => `<trkseg>${points.join("")}</trkseg>`).join("")}</trk>
</gpx>`;
const steady = (from, count, at) =>
  Array.from({ length: count }, (_, i) => point(from + i, at + i * 4));

test("a Strava file becomes a finished recording", () => {
  const run = readGpx(file([steady(0, 101, 0)]), who);
  assert.equal(run.kind, "Running");
  assert.equal(run.startedAt, start);
  assert.equal(run.activeMs, 400000);
  assert.ok(Math.abs(run.meters - 1112) < 2);
  assert.ok(parseRecording(JSON.stringify(run), "me").imported);
  const { minutes, track } = finishedTrack(run);
  assert.deepEqual([minutes, track.seconds, track.route.length], [7, 400, 1]);
});
test("stops and gaps between segments count neither time nor distance", () => {
  const stop = readGpx(
    file([[...steady(0, 11, 0), point(10, 70), ...steady(11, 10, 164)]]),
    who,
  );
  assert.equal(stop.activeMs, 76000);
  const split = readGpx(file([steady(0, 11, 0), steady(50, 11, 900)]), who);
  assert.equal(split.activeMs, 80000);
  assert.ok(Math.abs(split.meters - 222) < 2);
  assert.equal(split.segments.length, 2);
});
test("the type is recognized and can be missing", () => {
  const kind = (type) => readGpx(file([steady(0, 5, 0)], type), who).kind;
  assert.equal(kind("<type>cycling</type>"), "Cycling");
  assert.equal(kind("<type>hiking</type>"), "Walking");
  assert.equal(kind("<type>9</type>"), "Running");
  assert.equal(kind("<type>kayaking</type>"), "Other");
  assert.equal(kind(""), "Other");
});
test("unusable files are explained", () => {
  assert.throws(() => readGpx("\u000e\u0010.FIT", who), /Export GPX/);
  assert.throws(() => readGpx(file([]), who), /by hand/);
  assert.throws(
    () =>
      readGpx(file([steady(0, 9, 0)]).replace(/<time>.*?<\/time>/g, ""), who),
    /by hand/,
  );
});
