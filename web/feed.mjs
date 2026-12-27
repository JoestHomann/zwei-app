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
export const mealDetails = (post) =>
  photoFrame(post.photoId, post.title) +
  macroFigures(post) +
  (post.items.length
    ? `<p class="small post-items">${post.items.map((item) => `${e(item.name)} ${formatNumber(item.grams)} g`).join(" · ")}</p>`
    : "");
const mealContent = (post) =>
  photoFrame(post.photoId, post.title) +
  `<div class="row"><strong class="list-title">${e(post.title)}</strong>${post.energy == null ? "" : `<span class="metric">${formatNumber(Math.round(post.energy))} <small>kcal</small></span>`}</div>` +
  mealDetails({ ...post, photoId: null });
const content = {
  meal: mealContent,
  workout: (w) =>
    photoFrame(w.photoId, w.kind) +
    `<strong class="list-title">${e(w.kind)}</strong><div class="post-figures"><span class="big">${e(w.minutes)} <small>min</small></span>${w.meters ? `<span class="big">${formatKm(w.meters)} <small>km</small></span>` : ""}</div>`,
  goal: (result) =>
    `<p class="post-goal"><span class="goal-check" aria-hidden="true">✓</span>${goalNames[result.kind]} reached</p>`,
};

const dayIn = (timeZone, at) => {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(at));
  } catch {
    return null;
  }
};
// The day a post belongs to for the person reading it. Across time zones, something
// the partner logs on their own current day can carry another civil date than here.
function readerDay(d, entry, at, today) {
  const zone = entry.ownerId === d.me.id ? null : d.pair?.partner?.timeZone;
  if (zone && at && dayIn(zone, at) === entry.date)
    return localDay(new Date(at));
  return entry.date > today ? today : entry.date;
}
// Everything both people have explicitly shared, newest first.
export function feedItems(d, now = new Date()) {
  const today = localDay(now);
  const shared = (items = [], type, key) =>
    items
      .filter((entry) => entry.shared === true || entry.shared === 1)
      .map((entry) => {
        const at = entry[key] ?? "";
        return { type, entry, date: readerDay(d, entry, at, today), at };
      });
  return [
    // A goal is reached by an activity saved at the same moment, so it comes first.
    ...shared(d.goalResults, "goal", "reachedAt"),
    ...shared(d.mealPosts, "meal", "createdAt"),
    ...shared(d.workouts, "workout", "createdAt"),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}
const posts = (d, items) =>
  `<ul class="feed">${items
    .map(({ type, entry, date, at }) => {
      const mine = entry.ownerId === d.me.id;
      const name = mine ? d.me.name : (d.pair?.partner?.name ?? "Partner");
      return `<li><article class="post"><div class="post-head">${avatar(name, mine ? "" : "partner")}<div><strong>${mine ? "You" : e(name)}</strong><div class="small">${e(postTime(date, at))}</div></div></div>${content[type](entry)}</article></li>`;
    })
    .join("")}</ul>`;
// Today's posts. Older ones stay available without competing with the current day.
export function feed(d, earlierLimit = 30) {
  const items = feedItems(d);
  const today = localDay();
  const current = items.filter((item) => item.date === today);
  const earlier = items
    .filter((item) => item.date !== today)
    .slice(0, earlierLimit);
  return (
    (current.length
      ? posts(d, current)
      : `<section class="feed-empty"><h2>Nothing shared yet today</h2><p class="subtext">Activities, meals and reached goals appear here once one of you shares them.</p><div class="actions"><a href="#activity" class="btn secondary">Record an activity</a><a href="#nutrition" class="btn secondary">Add a meal</a></div></section>`) +
    (earlier.length
      ? `<details class="earlier-posts"><summary>Earlier posts (${earlier.length})</summary>${posts(d, earlier)}</details>`
      : "")
  );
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
