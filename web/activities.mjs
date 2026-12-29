import {
  asDay,
  escape as e,
  formatNumber,
  localDay,
  own,
  routeHash,
} from "./domain.mjs";
import { postKey, postMenu, workoutActions } from "./feed.mjs";
import { album } from "./photos.mjs";
import { trainingDetails } from "./training-view.mjs";
import { section } from "./layout.mjs";
import {
  albumOf,
  entryFigures,
  isAsked,
  isJoined,
  otherEntry,
} from "./together.mjs";
import { formatDuration, formatKm, pace } from "./track.mjs";

// The dashboard contains this many of the latest activities.
const listed = 500;
const isShared = (w) => w.shared === true || w.shared === 1;
const mine = (d) =>
  own(d, d.workouts).sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
  );
const written = (day, options) =>
  new Date(`${day.slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", options);
const count = (n) => `${n} ${n === 1 ? "activity" : "activities"}`;
const duration = (minutes) =>
  [
    minutes >= 60 && `${Math.floor(minutes / 60)} h`,
    (minutes < 60 || minutes % 60) && `${minutes % 60} min`,
  ]
    .filter(Boolean)
    .join(" ");

// Older entries can carry names that recording no longer offers.
const symbols = [
  [
    /walk|hik/i,
    '<circle cx="13" cy="4" r="1.8"/><path d="m12.5 8-1.5 6 3 3 1 5M11 14l-1 4-2.5 4M12.5 8 8.5 10v3.500M12.5 8l2.5 3.5 3 1"/>',
  ],
  [
    /run|jog/i,
    '<circle cx="15.5" cy="4" r="1.8"/><path d="m13 8-3 6 4 2.5-1 5.500M10 14l-1.5 3.500H4M13 8H8.500L6 11.500M13 8l3 3.500h4"/>',
  ],
  [
    /cycl|bike|ride/i,
    '<circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="m5.5 16.5 4-7h6l3 7M9.5 9.500l3 7h-7M8 6.500h3M12.5 16.500l3-7-1-4H17"/>',
  ],
  [
    /strength|gym|weight/i,
    '<path d="M3 9.500v5M6.5 6v12M17.5 6v12M21 9.500v5M6.5 12h11"/>',
  ],
  [
    /yoga|mobility|stretch/i,
    '<circle cx="12" cy="4.5" r="1.8"/><path d="M12 9v6M12 9.5 6 14M12 9.500l6 4.500M4 19.500c3.5 0 5.5-1.5 8-4.5 2.5 3 4.5 4.5 8 4.5"/>',
  ],
  [
    /swim/i,
    '<circle cx="17.5" cy="8" r="1.8"/><path d="m5 13.5 6-4L8.5 6M11 9.500l4 4M3 18c2-1.8 4-1.8 6 0s4 1.8 6 0 4-1.8 6 0"/>',
  ],
];
const symbol = (kind) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${symbols.find(([words]) => words.test(kind))?.[1] ?? '<path d="M3 12h4l3-7 4 14 3-7h4"/>'}</svg>`;

// Below one day, the date is known and other facts lead.
export const activityRow = (d, w, { facts, value } = {}) => {
  const photoId = w.photoId ?? albumOf(d, w)[0]?.id;
  return `<li><a class="activity" href="${routeHash(w.id)}"><span class="activity-thumb" aria-hidden="true">${symbol(w.kind)}${photoId ? `<img data-photo="${e(photoId)}" alt="">` : ""}</span><span class="entry-text"><strong>${e(w.kind)}</strong><span class="small">${[...(facts ?? [written(w.date, { weekday: "short", day: "numeric", month: "short" }), w.meters && `${formatKm(w.meters)} km`]), otherEntry(d, w) && `with ${e(d.pair.partner.name)}`].filter(Boolean).join(" · ")}</span></span>${value ?? `<span class="metric">${e(w.minutes)} <small>min</small></span>`}</a></li>`;
};
const rows = (d, items) =>
  `<ul class="activities">${items.map((w) => activityRow(d, w)).join("")}</ul>`;
const back = (hash, label) =>
  `<a class="back" href="${hash}" data-back><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>${label}</a>`;
const noneYet =
  '<p class="subtext">Your activities are collected here, with their photos and maps.</p><div class="actions"><a class="btn secondary" href="#activity">Record an activity</a></div>';

// The latest activities in Profile lead to the whole collection.
export function latestActivities(d) {
  const all = mine(d);
  return section(
    "Your activities",
    all.length
      ? `${rows(d, all.slice(0, 3))}<a class="btn secondary full" href="${routeHash()}">See all${all.length < listed ? ` ${all.length}` : ""}</a>`
      : noneYet,
  );
}

const visibility = { shared: "Shared", private: "Only you" };
// Only choices that lead to a different, non-empty list are offered.
function filters(d, all) {
  const uses = new Map();
  for (const { kind } of all) uses.set(kind, (uses.get(kind) ?? 0) + 1);
  const kinds = [...uses.keys()].sort((a, b) => uses.get(b) - uses.get(a));
  const shared = all.filter(isShared).length;
  const together = all.filter(isJoined).length;
  return {
    all: { label: "All", test: () => true },
    ...(d.pair && together && together < all.length
      ? { together: { label: "Together", test: isJoined } }
      : {}),
    ...(kinds.length > 1
      ? Object.fromEntries(
          kinds.map((kind) => [
            `kind:${kind}`,
            { label: kind, test: (w) => w.kind === kind },
          ]),
        )
      : {}),
    ...(d.pair && shared && shared < all.length
      ? {
          shared: { label: visibility.shared, test: isShared },
          private: { label: visibility.private, test: (w) => !isShared(w) },
        }
      : {}),
  };
}
export function activityCollection(d, filter = "all") {
  const all = mine(d);
  const choices = filters(d, all);
  const chosen = Object.hasOwn(choices, filter) ? filter : "all";
  const visible = all.filter(choices[chosen].test);
  const months = new Map();
  for (const w of visible) {
    const month = w.date.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), w]);
  }
  return (
    `${back("#profile", "Profile")}<div class="heading"><h1>Activities</h1></div>` +
    (Object.keys(choices).length > 1
      ? `<div class="chips chips-line" role="group" aria-label="Show">${Object.entries(
          choices,
        )
          .map(
            ([key, { label }]) =>
              `<button type="button" class="${key === chosen ? "selected" : "secondary"}" data-action="filter-activities" data-id="${e(key)}" aria-pressed="${key === chosen}">${e(label)}</button>`,
          )
          .join("")}</div>`
      : "") +
    (all.length
      ? `<p class="sr-only" role="status">${count(visible.length)}</p>${[
          ...months.values(),
        ]
          .map(
            (items) =>
              `<section class="month"><div class="month-head"><h2>${written(items[0].date, { month: "long", year: "numeric" })}</h2><span class="small">${count(items.length)} · ${duration(items.reduce((sum, w) => sum + w.minutes, 0))}</span></div>${rows(d, items)}</section>`,
          )
          .join("")}`
      : noneYet) +
    (all.length >= listed
      ? `<p class="note">Your latest ${listed} activities. Export all your data from Profile.</p>`
      : "")
  );
}

export function activityPage(d, routeId, { editingId = null, workoutForm }) {
  const w = mine(d).find((x) => encodeURIComponent(x.id) === routeId);
  const top = back(routeHash(), "Activities");
  if (!w)
    return `${top}<div class="heading"><h1>Not found</h1><p class="subtext">This activity was deleted or belongs to another account.</p></div>`;
  const editing = w.id === editingId;
  const speed = w.seconds ? pace(w.kind, w.meters, w.seconds) : null;
  const figure = (label, value, unit = "") =>
    `<div><dt>${label}</dt><dd class="value">${e(value)}${unit ? ` <small>${e(unit)}</small>` : ""}</dd></div>`;
  const facts = [
    w.seconds
      ? figure("Time", formatDuration(w.seconds))
      : figure("Time", w.minutes, "min"),
    w.meters ? figure("Distance", formatKm(w.meters), "km") : "",
    speed
      ? figure(
          w.kind === "Cycling" ? "Average speed" : "Pace",
          speed.value,
          speed.unit,
        )
      : "",
    w.kcal
      ? figure(
          w.kcalEstimated ? "Calories, estimated" : "Active calories",
          formatNumber(w.kcal),
          "kcal",
        )
      : "",
  ].join("");
  const hidden = [w.hasRoute && "map", w.kcal && "calories"].filter(Boolean);
  const shared = d.pair && isShared(w);
  const other = otherEntry(d, w);
  const partner = e(d.pair?.partner.name);
  const date = written(w.date, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return `${top}<article class="activity-page" data-post="${e(postKey({ type: "workout", id: w.id }))}"><div class="activity-head"><div class="heading"><p class="eyebrow">${date}</p><h1>${e(w.kind)}</h1>${other ? `<p class="subtext">You and ${partner}, together</p>` : ""}</div>${editing ? "" : postMenu(workoutActions(d, w), "Options for this activity")}</div>${
    editing
      ? workoutForm(d, w)
      : album(albumOf(d, w), `${w.kind}, ${asDay(w.date)}`) +
        (other ? `<h2 class="person-title">You</h2>` : "") +
        `<dl class="activity-figures">${facts}</dl>` +
        (other
          ? `<h2 class="person-title">${partner}</h2>${entryFigures(other)}`
          : "") +
        (w.note ? `<p class="activity-note">${e(w.note)}</p>` : "") +
        trainingDetails(d, w.id) +
        (w.hasRoute
          ? `<div class="map" data-route-map="${e(w.id)}"></div>`
          : "") +
        `<p class="note">${w.imported && !w.hasRoute ? "From Apple Health. " : ""}${
          other
            ? `Both of you can change type, date and note, and add photos.${hidden.length ? ` Only you can see your ${hidden.join(" and ")}.` : ""}`
            : shared
              ? `Shared with ${partner}.${isAsked(w) ? ` Waiting for ${partner} to confirm that you did this together.` : ""}${hidden.length ? ` Only you can see the ${hidden.join(" and ")}.` : ""}`
              : "Only you can see this activity."
        }</p>`
  }</article>`;
}
