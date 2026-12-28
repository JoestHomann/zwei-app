export const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
export const highFiveText = "High Five! 🙌";
export const nudgeText = "Thinking of you 👋";
export const isGesture = (text) => [highFiveText, nudgeText].includes(text);
export const moodLabels = {
  good: "I'm feeling good",
  motivation: "I could use some motivation",
  together: "I'd love to do something together",
  support: "I need some support today",
};
// Whole days from today to a civil date. Negative for past dates.
export function daysUntil(iso, now = new Date()) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return Math.round(
    (Date.UTC(y, m - 1, d) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
      86400000,
  );
}
export const localDay = (date = new Date()) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
export const asLocal = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
};
export const asTime = (iso) =>
  new Date(iso).toLocaleTimeString("en-GB", { timeStyle: "short" });
export const formatNumber = (value) =>
  new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(value);
export const asDay = (iso) => {
  const d = new Date(String(iso).slice(0, 10) + "T12:00:00");
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};
export function weekStart(date = new Date()) {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d;
}
export function weeklyMinutes(
  workouts,
  { ownerId, sharedOnly = false, date = new Date() } = {},
) {
  const start = localDay(weekStart(date));
  const end = new Date(weekStart(date));
  end.setDate(end.getDate() + 7);
  return workouts
    .filter(
      (w) =>
        (!ownerId || w.ownerId === ownerId) &&
        (!sharedOnly || w.shared === true || w.shared === 1) &&
        w.date.slice(0, 10) >= start &&
        w.date.slice(0, 10) < localDay(end),
    )
    .reduce((sum, w) => sum + Number(w.minutes), 0);
}
export function activityTrend(workouts, options = {}) {
  const current = weekStart(options.date ?? new Date());
  return Array.from({ length: 8 }, (_, i) => {
    const d = new Date(current);
    d.setDate(d.getDate() - (7 - i) * 7);
    return {
      label: asDay(localDay(d)),
      value: weeklyMinutes(workouts, { ...options, date: d }),
    };
  });
}
export const inWeek = (day, date = new Date()) => {
  const start = weekStart(date);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return day >= localDay(start) && day < localDay(end);
};
export const own = (data, items) =>
  items.filter((item) => item.ownerId === data.me.id);
export const goalPercentage = (value, goal) =>
  Math.max(0, goal > 0 ? Math.round((value / goal) * 100) : 0);
export const percent = (value, goal) =>
  Math.min(100, goalPercentage(value, goal));
// The collection of own activities, and one of them, are pages below Profile.
export const routeHash = (id) =>
  id ? `#activities/${encodeURIComponent(id)}` : "#activities";
export const activityRoute = (hash) => {
  const match = /^#activities(?:\/(.+))?$/.exec(hash);
  return match && { id: match[1] ?? null };
};
const tabs = ["today", "activity", "nutrition", "plan", "profile"];
export const safeTab = (hash) => {
  const name = hash.replace("#", "");
  // Links saved before Plan replaced Together still work.
  if (name === "together") return "plan";
  if (activityRoute(hash)) return "profile";
  return tabs.includes(name) ? name : "today";
};
export function connectedWeek(days, date = new Date()) {
  const monday = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    const day = localDay(d);
    return { day, connected: days.includes(day) };
  });
}
export function localDateTime(value) {
  const d = new Date(value);
  return `${localDay(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
export const deviceTimeZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export function localInstant(value, original = null) {
  // Keep the original instant when editing a date in a repeated fall-back hour.
  if (original && localDateTime(original) === value) return original;
  const date = new Date(value);
  // A spring-forward gap must not silently shift the selected wall time.
  return Number.isFinite(date.getTime()) && localDateTime(date) === value
    ? date.toISOString()
    : null;
}
// The same local time in the following weeks, also across a clock change.
export const weeklyRepeats = (iso, weeks) =>
  Array.from({ length: Math.max(0, weeks - 1) }, (_, i) => {
    const date = new Date(iso);
    date.setDate(date.getDate() + 7 * (i + 1));
    return date.toISOString();
  });
export function scheduleTimes(
  value,
  partnerZone,
  localZone = deviceTimeZone(),
) {
  const date = new Date(value);
  const format = (zone) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZoneName: "shortOffset",
    }).format(date);
  const local = format(localZone);
  let partner = null;
  if (partnerZone) {
    try {
      partner = format(partnerZone);
    } catch {
      partner = `${partnerZone} (time unavailable on this device)`;
    }
  }
  return { local, partner: partner === local ? null : partner };
}
// A workout date stays current until a day after it ends, so both can still complete it.
export function dateState({ date, minutes = 0, status }, now = Date.now()) {
  const start = Date.parse(date);
  const end = start + minutes * 60000;
  if (now < start) return "upcoming";
  return now < (status === "accepted" ? end + 864e5 : end) ? "current" : "past";
}

// Exponential smoothing with a seven-day half-life, so irregular gaps between
// entries are weighted by elapsed time. Returns the entries from oldest to newest.
export function smoothedWeights(weights) {
  let trend = null,
    previous = null;
  return weights
    .map((w) => ({ date: w.date, kg: Number(w.kg) }))
    .filter((w) => Number.isFinite(w.kg))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((w) => {
      const day = Date.parse(w.date + "T00:00:00Z") / 86400000;
      const elapsed = previous === null ? 0 : Math.max(1, day - previous);
      trend =
        trend === null
          ? w.kg
          : trend + (w.kg - trend) * (1 - 0.5 ** (elapsed / 7));
      previous = day;
      return { ...w, trend };
    });
}
