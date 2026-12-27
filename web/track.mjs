// Live activity recording: distance, time and route, without any browser API.
export const recordingKinds = [
  "Walking",
  "Running",
  "Cycling",
  "Strength training",
  "Yoga / Mobility",
  "Swimming",
  "Other",
];
// Fastest plausible speed in metres per second. Kinds without one are timed only.
const topSpeed = { Walking: 5, Running: 12, Cycling: 30 };
export const usesLocation = (kind) => Object.hasOwn(topSpeed, kind);
const maxAccuracy = 40;
export const maxRouteLength = 12000;

const radians = (degrees) => (degrees * Math.PI) / 180;
export function distance([latA, lngA], [latB, lngB]) {
  const h =
    Math.sin(radians(latB - latA) / 2) ** 2 +
    Math.cos(radians(latA)) *
      Math.cos(radians(latB)) *
      Math.sin(radians(lngB - lngA) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Plain data, so an interrupted recording can be stored and continued.
export const newRecording = ({ id, actorId, kind, now = Date.now() }) => ({
  id,
  actorId,
  kind,
  status: "recording",
  startedAt: now,
  resumedAt: now,
  activeMs: 0,
  meters: 0,
  segments: [[]],
  rejected: 0,
});
export function parseRecording(text, actorId) {
  try {
    const value = JSON.parse(text);
    const valid =
      value.actorId === actorId &&
      /^[0-9a-f]{32}$/.test(value.id) &&
      recordingKinds.includes(value.kind) &&
      ["recording", "paused", "finished"].includes(value.status) &&
      [value.startedAt, value.activeMs, value.meters].every(Number.isFinite) &&
      (value.status !== "recording" || Number.isFinite(value.resumedAt)) &&
      Array.isArray(value.segments) &&
      value.segments.length > 0 &&
      value.segments.every(
        (segment) =>
          Array.isArray(segment) &&
          segment.every(
            (point) =>
              Array.isArray(point) &&
              point.length === 3 &&
              point.every(Number.isFinite),
          ),
      );
    return valid ? { ...value, rejected: 0 } : null;
  } catch {
    return null;
  }
}
export const activeTime = (recording, now = Date.now()) =>
  recording.activeMs +
  (recording.status === "recording"
    ? Math.max(0, now - recording.resumedAt)
    : 0);
export function pause(recording, now = Date.now(), status = "paused") {
  recording.activeMs = activeTime(recording, now);
  recording.resumedAt = null;
  recording.status = status;
}
export function resume(recording, now = Date.now()) {
  recording.status = "recording";
  recording.resumedAt = now;
  // Moving during a pause must not count, so the route continues separately.
  if (recording.segments.at(-1).length) recording.segments.push([]);
}
// Adds a position if it is precise and plausible. Returns whether the route changed.
export function addPosition(recording, { lat, lng, accuracy, time }) {
  if (
    recording.status !== "recording" ||
    ![lat, lng, accuracy, time].every(Number.isFinite) ||
    accuracy > maxAccuracy
  )
    return false;
  const segment = recording.segments.at(-1);
  const point = [
    Math.round(lat * 1e5) / 1e5,
    Math.round(lng * 1e5) / 1e5,
    time,
  ];
  const last = segment.at(-1);
  if (!last) {
    segment.push(point);
    return true;
  }
  const moved = distance(last, point);
  // Standing still makes positions wander within their accuracy.
  if (moved < Math.max(5, accuracy / 2)) return false;
  const seconds = Math.max(1, (time - last[2]) / 1000);
  if (moved / seconds > topSpeed[recording.kind]) {
    // A single jump is an error. Several in a row mean the earlier position was wrong.
    if (++recording.rejected < 4) return false;
    recording.rejected = 0;
    recording.segments.push([point]);
    return true;
  }
  recording.rejected = 0;
  recording.meters += moved;
  segment.push(point);
  return true;
}

// Google's encoded polyline format with five decimals.
export function encodeRoute(points) {
  let previous = [0, 0],
    out = "";
  for (const point of points) {
    const current = [Math.round(point[0] * 1e5), Math.round(point[1] * 1e5)];
    for (const axis of [0, 1]) {
      const delta = current[axis] - previous[axis];
      let value = delta < 0 ? ~(delta << 1) : delta << 1;
      while (value >= 0x20) {
        out += String.fromCharCode((0x20 | (value & 0x1f)) + 63);
        value >>= 5;
      }
      out += String.fromCharCode(value + 63);
    }
    previous = current;
  }
  return out;
}
export function decodeRoute(line) {
  const points = [],
    current = [0, 0];
  let index = 0;
  while (index < line.length) {
    for (const axis of [0, 1]) {
      let shift = 0,
        value = 0,
        byte;
      do {
        byte = line.charCodeAt(index++) - 63;
        value |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < line.length);
      current[axis] += value & 1 ? ~(value >> 1) : value >> 1;
    }
    points.push([current[0] / 1e5, current[1] / 1e5]);
  }
  return points;
}
// Douglas-Peucker: drops points that lie within the tolerance of the simplified line.
export function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const scale = Math.cos(radians(points[0][0])) * 111320;
  const flat = points.map(([lat, lng]) => [lng * scale, lat * 111320]);
  const keep = new Set([0, points.length - 1]);
  const ranges = [[0, points.length - 1]];
  while (ranges.length) {
    const [from, to] = ranges.pop();
    const [ax, ay] = flat[from],
      dx = flat[to][0] - ax,
      dy = flat[to][1] - ay,
      length = dx * dx + dy * dy;
    let farthest = 0,
      split = -1;
    for (let i = from + 1; i < to; i++) {
      const [x, y] = flat[i];
      const at = length
        ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length))
        : 0;
      const off = Math.hypot(x - ax - at * dx, y - ay - at * dy);
      if (off > farthest) [farthest, split] = [off, i];
    }
    if (farthest > tolerance) {
      keep.add(split);
      ranges.push([from, split], [split, to]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}
// What is sent to the server. Longer routes lose detail until they fit into one request.
export function finishedTrack(recording) {
  const seconds = Math.min(
    86400,
    Math.max(1, Math.round(recording.activeMs / 1000)),
  );
  const segments = recording.segments
    .filter((segment) => segment.length > 1)
    .slice(0, 200);
  let route = [];
  for (let tolerance = 3; ; tolerance *= 1.6) {
    route = segments.map((segment) =>
      encodeRoute(simplify(segment, tolerance)),
    );
    if (
      tolerance > 5000 ||
      route.reduce((sum, line) => sum + line.length, 0) <= maxRouteLength
    )
      break;
  }
  return {
    minutes: Math.min(1440, Math.max(1, Math.round(seconds / 60))),
    track: {
      seconds,
      meters: Math.min(1000000, Math.round(recording.meters)),
      route,
    },
  };
}

export const formatDuration = (seconds) => {
  const total = Math.max(0, Math.floor(seconds));
  const parts = [Math.floor(total / 60) % 60, total % 60].map((part) =>
    String(part).padStart(2, "0"),
  );
  const hours = Math.floor(total / 3600);
  return (hours ? hours + ":" : "") + parts.join(":");
};
export const formatKm = (meters) => (Math.floor(meters / 10) / 100).toFixed(2);
// Pace for activities on foot, speed for cycling. Too short a distance gives neither.
export function pace(kind, meters, seconds) {
  if (meters < 50 || seconds < 1) return null;
  return kind === "Cycling"
    ? { value: ((meters / seconds) * 3.6).toFixed(1), unit: "km/h" }
    : { value: formatDuration(seconds / (meters / 1000)), unit: "/km" };
}

const tileSize = 256;
const project = ([lat, lng], zoom) => {
  const size = tileSize * 2 ** zoom,
    sin = Math.sin(radians(Math.max(-85, Math.min(85, lat))));
  return [
    ((lng + 180) / 360) * size,
    (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  ];
};
// Positions map images and route lines in a frame. Follows `center` or fits the whole route.
export function mapLayout(segments, { width, height, center = null }) {
  const points = segments.flat();
  if (!points.length || !width || !height) return null;
  let zoom = 16,
    middle;
  if (center) middle = project(center, zoom);
  else
    for (zoom = 17; ; zoom--) {
      const flat = points.map((point) => project(point, zoom));
      const xs = flat.map(([x]) => x),
        ys = flat.map(([, y]) => y);
      const [left, right, top, bottom] = [
        xs.reduce((a, b) => Math.min(a, b)),
        xs.reduce((a, b) => Math.max(a, b)),
        ys.reduce((a, b) => Math.min(a, b)),
        ys.reduce((a, b) => Math.max(a, b)),
      ];
      middle = [(left + right) / 2, (top + bottom) / 2];
      if (
        zoom <= 2 ||
        (right - left <= width - 48 && bottom - top <= height - 48)
      )
        break;
    }
  const origin = [middle[0] - width / 2, middle[1] - height / 2];
  const tiles = [];
  for (
    let x = Math.floor(origin[0] / tileSize);
    x * tileSize < origin[0] + width;
    x++
  )
    for (
      let y = Math.floor(origin[1] / tileSize);
      y * tileSize < origin[1] + height;
      y++
    )
      if (x >= 0 && y >= 0 && x < 2 ** zoom && y < 2 ** zoom)
        tiles.push({
          key: `${zoom}/${x}/${y}`,
          left: Math.round(x * tileSize - origin[0]),
          top: Math.round(y * tileSize - origin[1]),
        });
  return {
    tiles,
    lines: segments
      .filter((segment) => segment.length)
      .map((segment) =>
        segment.map((point) => {
          const [x, y] = project(point, zoom);
          return [
            Math.round((x - origin[0]) * 10) / 10,
            Math.round((y - origin[1]) * 10) / 10,
          ];
        }),
      ),
  };
}
