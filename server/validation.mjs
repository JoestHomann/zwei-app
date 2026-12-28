export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const fail = (status, msg) => {
  throw new HttpError(status, msg);
};
export const validate = (ok, message = "Invalid input") => {
  if (!ok) fail(400, message);
};
export const text = (value, max = 120) => {
  validate(typeof value === "string");
  const out = value.trim();
  validate(out.length > 0 && out.length <= max);
  return out;
};
export const number = (value, min, max, integer = true) => {
  validate(
    typeof value === "number" &&
      Number.isFinite(value) &&
      value >= min &&
      value <= max &&
      (!integer || Number.isInteger(value)),
  );
  return value;
};
export const timeZone = (value) => {
  const zone = text(value, 80);
  validate(
    /^[A-Za-z][A-Za-z0-9_+/-]*$/.test(zone),
    "Choose a valid time zone.",
  );
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
    }).resolvedOptions().timeZone;
  } catch {
    fail(400, "Choose a valid time zone.");
  }
};
// Client-generated identifier of one submission, reused when the same entry is retried.
export const submissionId = (value) => {
  validate(typeof value === "string" && /^[0-9a-f]{32}$/.test(value));
  return value;
};
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
export function day(value) {
  validate(typeof value === "string" && dayPattern.test(value));
  const parsed = new Date(value + "T00:00:00Z");
  validate(
    Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value,
  );
  return value;
}
export const activityDay = (value) => {
  const validated = day(value);
  // One-day allowance accommodates differing local dates at UTC boundaries.
  validate(
    validated <= new Date(Date.now() + 864e5).toISOString().slice(0, 10),
    "Date is in the future",
  );
  return validated;
};
export const instant = (value) => {
  validate(
    typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value),
  );
  day(value.slice(0, 10));
  validate(
    Number(value.slice(11, 13)) <= 23 && Number(value.slice(14, 16)) <= 59,
  );
  const parsed = new Date(value);
  validate(
    Number.isFinite(parsed.getTime()) &&
      parsed.toISOString() === value &&
      parsed.getTime() >= Date.now() - 60000 &&
      parsed.getTime() <= Date.now() + 366 * 864e5,
  );
  return parsed.toISOString();
};
// The start of a recording: any time up to now, with room for a wrong clock.
export const pastInstant = (value) => {
  const parsed = new Date(typeof value === "string" ? value : NaN);
  validate(
    Number.isFinite(parsed.getTime()) &&
      parsed.toISOString() === value &&
      parsed.getTime() <= Date.now() + 864e5,
  );
  return value;
};
export const planDay = (value) => {
  const parsed = day(value);
  validate(
    parsed >= new Date(Date.now() - 864e5).toISOString().slice(0, 10) &&
      parsed <= new Date(Date.now() + 366 * 864e5).toISOString().slice(0, 10),
    "Cooking date: today through one year from now",
  );
  return parsed;
};
export const email = (value) => {
  const out = text(value, 254).toLowerCase();
  validate(
    /^[^\s@,;<>\\()[\]":\x00-\x1f\x7f]+@[^\s@,;<>\\()[\]":\x00-\x1f\x7f]+\.[^\s@,;<>\\()[\]":\x00-\x1f\x7f]+$/.test(
      out,
    ),
    "Invalid email address",
  );
  return out;
};
