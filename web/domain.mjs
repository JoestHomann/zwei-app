export const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
export const highFiveText = "High Five! 🙌";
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
export const own = (data, items) =>
  items.filter((item) => item.ownerId === data.me.id);
export const goalPercentage = (value, goal) =>
  Math.max(0, goal > 0 ? Math.round((value / goal) * 100) : 0);
export const percent = (value, goal) =>
  Math.min(100, goalPercentage(value, goal));
export const safeTab = (hash) =>
  ["today", "activity", "nutrition", "together", "profile"].includes(
    hash.replace("#", ""),
  )
    ? hash.replace("#", "")
    : "today";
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
