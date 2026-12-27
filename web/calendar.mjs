// A local calendar download, not a calendar invitation or a synchronized meeting.
const escapeText = (value) =>
  String(value)
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
const stamp = (value) =>
  new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
function fold(line) {
  const encoder = new TextEncoder();
  let current = "",
    n = 0;
  const rows = [];
  for (const char of line) {
    const width = encoder.encode(char).length;
    if (n + width > 75) {
      rows.push(current);
      current = " ";
      n = 1;
    }
    current += char;
    n += width;
  }
  rows.push(current);
  return rows.join("\r\n");
}
export function calendarEvent(date, now = new Date()) {
  if (
    date.status !== "accepted" ||
    !Number.isFinite(Date.parse(date.date)) ||
    !Number.isInteger(date.minutes) ||
    date.minutes <= 0 ||
    typeof date.id !== "string"
  )
    throw new Error("A confirmed date is required.");
  const end = new Date(Date.parse(date.date) + date.minutes * 60000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ZWEI//Workout Date//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    "UID:" + escapeText(date.id) + "@zwei.local",
    "DTSTAMP:" + stamp(now),
    "DTSTART:" + stamp(date.date),
    "DTEND:" + stamp(end),
    "SUMMARY:" + escapeText(date.title),
    "DESCRIPTION:Workout date planned with ZWEI.",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
