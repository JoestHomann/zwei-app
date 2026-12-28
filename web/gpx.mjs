import {
  addPosition,
  distance,
  newRecording,
  recordingKinds,
  usesLocation,
} from "./track.mjs";

// Turns an exported GPX file into a finished recording, without any browser API.
export const maxGpxSize = 25 * 1024 * 1024;

// Strava writes a word for the type; older files contain its number instead.
const kinds = [
  [/walk|hik/i, "Walking"],
  [/run|^9$/i, "Running"],
  [/cycl|bik|ride|^1$/i, "Cycling"],
];
const kindOf = (type) =>
  recordingKinds.find((kind) => kind.toLowerCase() === type.toLowerCase()) ??
  kinds.find(([pattern]) => pattern.test(type))?.[1] ??
  "Other";
const attribute = (tag, name) => {
  const value = new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag);
  return value?.[1].trim() ? Number(value[1]) : NaN;
};
const element = (body, name) =>
  new RegExp(`<${name}(?:\\s[^>]*)?>([^<]*)</${name}>`).exec(body)?.[1].trim();

// Throws an error with a message for the person when the file cannot be used.
export function readGpx(text, { id, actorId }) {
  if (!/<gpx[\s>]/.test(text))
    throw new Error(
      "This is not a GPX file. In Strava, choose Export GPX, not Export Original.",
    );
  const track = text.slice(Math.max(0, text.indexOf("<trk>")));
  const kind = kindOf(element(track.split("<trkseg")[0], "type") ?? "");
  let recording = null,
    previous = -Infinity,
    activeMs = 0;
  for (const segment of track.split(/<trkseg[\s>]/).slice(1)) {
    if (recording?.segments.at(-1).length) recording.segments.push([]);
    for (const [, tag, body] of segment.matchAll(
      /<trkpt(\s[^>]*[^/])>([\s\S]*?)<\/trkpt>/g,
    )) {
      const lat = attribute(tag, "lat"),
        lng = attribute(tag, "lon"),
        time = Date.parse(element(body, "time") ?? "");
      if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || !(time > previous))
        continue;
      previous = time;
      recording ??= newRecording({ id, actorId, kind, now: time });
      const count = recording.segments.length,
        last = recording.segments.at(-1).at(-1);
      // The app that recorded the file has already removed imprecise positions.
      const added = addPosition(recording, { lat, lng, accuracy: 5, time });
      if (!added || !last || recording.segments.length !== count) continue;
      const gap = time - last[2];
      // Hardly any movement for a while was a stop, such as a red light.
      if (gap <= 20000 || distance(last, [lat, lng]) / (gap / 1000) >= 0.5)
        activeMs += gap;
    }
  }
  if (!recording || !activeMs)
    throw new Error(
      "This file contains no route with times. Add the activity by hand instead.",
    );
  return {
    ...recording,
    status: "finished",
    resumedAt: null,
    activeMs,
    imported: true,
  };
}
export const showsRoute = (recording) =>
  Boolean(recording.imported) || usesLocation(recording.kind);
