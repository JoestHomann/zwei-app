import {
  asDay,
  asTime,
  escape as e,
  formatNumber,
  localDay,
  weekStart,
} from "./domain.mjs";
import { formatKm } from "./track.mjs";

const initial = (name) => e(Array.from(name.trim())[0]?.toUpperCase() ?? "?");
export const avatar = (name, cls = "") =>
  `<span class="avatar ${cls}" aria-hidden="true">${initial(name)}</span>`;

const goalNames = {
  activity: "Weekly activity goal",
  exercise: "Exercise calorie goal",
};

// Days are the civil dates people entered. The time is shown when it belongs to that day.
export function postTime(date, at, now = new Date()) {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const day =
    { [localDay(now)]: "Today", [localDay(yesterday)]: "Yesterday" }[date] ??
    asDay(date);
  return at && localDay(new Date(at)) === date ? `${day}, ${asTime(at)}` : day;
}

const macros = [
  ["Protein", "protein"],
  ["Carbs", "carbs"],
  ["Fat", "fat"],
];
export function macroFigures(values) {
  const known = macros.filter(([, key]) => values[key] != null);
  return known.length
    ? `<dl class="macros">${known.map(([label, key]) => `<div><dt>${label}</dt><dd>${formatNumber(values[key])} <small>g</small></dd></div>`).join("")}</dl>`
    : "";
}
// The app loads the image once it comes into view.
export const photoFrame = (id, title) =>
  id
    ? `<div class="post-photo"><img data-photo="${e(id)}" alt="Photo of ${e(title)}"></div>`
    : "";
export function mealContent(post) {
  return (
    photoFrame(post.photoId, post.title) +
    `<div class="row"><strong class="list-title">${e(post.title)}</strong>${post.energy == null ? "" : `<span class="metric">${formatNumber(Math.round(post.energy))} <small>kcal</small></span>`}</div>` +
    macroFigures(post) +
    (post.items.length
      ? `<p class="small post-items">${post.items.map((item) => `${e(item.name)} ${formatNumber(item.grams)} g`).join(" · ")}</p>`
      : "")
  );
}
const content = {
  meal: mealContent,
  workout: (w) =>
    photoFrame(w.photoId, w.kind) +
    `<div class="row"><div><strong class="list-title">${e(w.kind)}</strong>${w.meters ? `<div class="small">${formatKm(w.meters)} km</div>` : ""}</div><span class="metric">${e(w.minutes)} <small>min</small></span></div>`,
  goal: (result) =>
    `<div class="row"><strong class="list-title">${goalNames[result.kind]}</strong><span class="tag success">✓ Reached</span></div>`,
};

// Everything both people have explicitly shared, newest first.
export function feedItems(d) {
  const shared = (items = [], type, at) =>
    items
      .filter((entry) => entry.shared === true || entry.shared === 1)
      .map((entry) => ({ type, entry, date: entry.date, at: entry[at] ?? "" }));
  return [
    // A goal is reached by an activity saved at the same moment, so it comes first.
    ...shared(d.goalResults, "goal", "reachedAt"),
    ...shared(d.mealPosts, "meal", "createdAt"),
    ...shared(d.workouts, "workout", "createdAt"),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}
export function feed(d, limit) {
  const items = feedItems(d).slice(0, limit);
  if (!items.length)
    return '<p class="empty">Nothing shared yet. Activities, meals and reached goals appear here once one of you shares them.</p>';
  return `<ul class="list feed">${items
    .map(({ type, entry, date, at }) => {
      const mine = entry.ownerId === d.me.id;
      const name = mine ? d.me.name : (d.pair?.partner?.name ?? "Partner");
      return `<li><article class="post"><div class="post-head">${avatar(name, mine ? "" : "partner")}<div><strong>${mine ? "You" : e(name)}</strong><div class="small">${e(postTime(date, at))}</div></div></div>${content[type](entry)}</article></li>`;
    })
    .join("")}</ul>`;
}

// This week's state of the goals a partner has chosen to report.
export function reportedGoals(d) {
  const { id, reportedGoals: kinds = [] } = d.pair.partner;
  const week = localDay(weekStart());
  return kinds
    .map((kind) => {
      const reached = (d.goalResults ?? []).some(
        (x) => x.ownerId === id && x.kind === kind && x.week === week,
      );
      return `<div class="goal-state"><span>${goalNames[kind]}</span><span class="tag ${reached ? "success" : ""}">${reached ? "✓ Reached" : "On the way"}</span></div>`;
    })
    .join("");
}
