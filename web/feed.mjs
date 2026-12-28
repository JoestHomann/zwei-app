import {
  asDay,
  asTime,
  escape as e,
  connectedWeek,
  daysUntil,
  formatNumber,
  isGesture,
  localDay,
  moodLabels,
  weekStart,
} from "./domain.mjs";
import { ownEmojis } from "./reactions.mjs";
import {
  albumOf,
  bothFigures,
  entryFigures,
  isAsked,
  isJoined,
  otherEntry,
} from "./together.mjs";

const initial = (name) => e(Array.from(name.trim())[0]?.toUpperCase() ?? "?");
// The initial stays visible until the picture has loaded, and when there is none.
export const avatar = ({ name, photoId }, cls = "") =>
  `<span class="avatar ${cls}" aria-hidden="true">${initial(name)}${photoId ? `<img data-photo="${e(photoId)}" alt="">` : ""}</span>`;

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
// Several photos stand side by side. The next one is partly visible, so it is clear that
// the row can be moved.
export function album(photos, title, key) {
  if (photos.length < 2)
    return photos.length
      ? photoFrame(
          photos[0].id,
          photos[0].by ? `${title}, by ${photos[0].by}` : title,
        )
      : "";
  return `<div class="album" role="group" tabindex="0" data-album="${e(key)}" aria-label="${photos.length} photos of ${e(title)}">${photos
    .map(
      ({ id, by }, i) =>
        `<figure><div class="post-photo"><img data-photo="${e(id)}" alt="Photo ${i + 1} of ${photos.length} of ${e(title)}"></div><figcaption class="small">${i + 1} of ${photos.length}${by ? ` · ${e(by)}` : ""}</figcaption></figure>`,
    )
    .join("")}</div>`;
}
export const mealDetails = (post) =>
  photoFrame(post.photoId, post.title) +
  macroFigures(post) +
  (post.items.length
    ? `<p class="small post-items">${post.items
        .map(
          (item) =>
            e(item.name) +
            (item.grams == null ? "" : ` ${formatNumber(item.grams)} g`),
        )
        .join(" · ")}</p>`
    : "");
const mealContent = (post) =>
  photoFrame(post.photoId, post.title) +
  `<div class="row"><strong class="list-title">${e(post.title)}</strong>${post.energy == null ? "" : `<span class="metric">${formatNumber(Math.round(post.energy))} <small>kcal</small></span>`}</div>` +
  mealDetails({ ...post, photoId: null });
const content = {
  meal: mealContent,
  workout: (w, d) =>
    album(albumOf(d, w), w.kind, w.id) +
    `<strong class="list-title">${e(w.kind)}</strong>${isJoined(w) && otherEntry(d, w) ? bothFigures(d, w) : entryFigures(w)}${w.note ? `<p class="post-text">${e(w.note)}</p>` : ""}${isAsked(w) && w.ownerId === d.me.id ? `<p class="note">Waiting for ${e(d.pair.partner.name)} to confirm that you did this together.</p>` : ""}`,
  goal: () =>
    `<p class="post-goal"><span class="goal-check" aria-hidden="true">✓</span>Weekly activity goal reached</p>`,
  message: (x) =>
    photoFrame(x.photoId, "a shared moment") +
    (x.text ? `<p class="post-text">${e(x.text)}</p>` : ""),
  team: () =>
    `<p class="post-goal"><span class="goal-check" aria-hidden="true">✓</span>You both reached your weekly goal</p>`,
};

content.together = content.workout;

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
const goalPostId = (result) =>
  [result.ownerId, result.kind, result.week].join(":");
// A week in which both partners reached their own goal is a success of the team.
function teamWeeks(d) {
  const shared = (d.goalResults ?? []).filter((x) => x.shared);
  return [...new Set(shared.map((x) => x.week))]
    .map((week) => [week, shared.filter((x) => x.week === week)])
    .filter(([, results]) => new Set(results.map((x) => x.ownerId)).size === 2)
    .map(([week, results]) => {
      const last = results.reduce((a, b) =>
        a.reachedAt > b.reachedAt ? a : b,
      );
      return { id: week, date: last.date, reachedAt: last.reachedAt };
    });
}
// Everything both people have explicitly shared, newest first. Without a partner,
// the feed is a private diary of the person's own entries.
export function feedItems(d, now = new Date()) {
  const today = localDay(now);
  const visible = (entry) =>
    d.pair ? entry.shared === true || entry.shared === 1 : true;
  const posts = (items = [], type, key) =>
    items.filter(visible).map((entry) => {
      const at = entry[key] ?? "";
      return {
        type,
        entry,
        id: type === "goal" ? goalPostId(entry) : entry.id,
        date: readerDay(d, entry, at, today),
        at,
      };
    });
  // Two confirmed entries are one post. It stays where the first of them was.
  const workoutPosts = () =>
    posts(d.workouts, "workout", "createdAt").flatMap((post) => {
      const other = d.pair && otherEntry(d, post.entry);
      if (!other) return [post];
      if (post.entry.ownerId !== d.me.id) return [];
      const at = [post.at, other.createdAt ?? ""].sort()[0];
      return [{ ...post, type: "together", id: post.entry.togetherId, at }];
    });
  const spoken = (items = [], type, at) =>
    d.pair
      ? items.map((entry) => ({
          type,
          entry,
          id: entry.id,
          at: at(entry) ?? "",
          date: at(entry) ? localDay(new Date(at(entry))) : entry.date,
        }))
      : [];
  return [
    // A goal is reached by an activity saved at the same moment, so it comes first.
    ...spoken(d.pair ? teamWeeks(d) : [], "team", (x) => x.reachedAt),
    ...posts(d.goalResults, "goal", "reachedAt"),
    ...posts(d.mealPosts, "meal", "createdAt"),
    ...workoutPosts(),
    ...spoken(d.checkins, "checkin", (x) => x.createdAt),
    ...spoken(d.encouragements, "message", (x) => x.date),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}
// Today also covers yesterday evening, so that the morning does not start empty.
export function isCurrent({ date, at }, now = new Date()) {
  if (date === localDay(now)) return true;
  const evening = new Date(now);
  evening.setDate(evening.getDate() - 1);
  evening.setHours(17, 0, 0, 0);
  return (
    date === localDay(evening) &&
    Boolean(at) &&
    Date.parse(at) >= evening.getTime()
  );
}
export const postKey = ({ type, id }) => `${type}|${id}`;
// Moods and short messages take one line, so that meals and workouts stand out.
const isSlim = ({ type, entry }) =>
  type === "checkin" || (type === "message" && !entry.photoId);
const menuItem =
  (id) =>
  (label, action, cls = "") =>
    `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}">${e(label)}</button>`;
export const postMenu = (items, label) =>
  `<details class="post-menu" name="post-menu"><summary aria-label="${e(label)}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></summary><div class="post-menu-items">${items.filter(Boolean).join("")}</div></details>`;
// The actions of an own activity, in Today and on its own page.
export function workoutActions(d, w) {
  const item = menuItem(w.id);
  const joined = d.pair && isJoined(w);
  return [
    item("Edit", "edit-workout"),
    `<label class="file-button">Add photos<input type="file" accept="image/*" multiple data-workout-photo="${e(w.id)}"></label>`,
    w.photoId && item("Remove photos", "edit-workout-photos"),
    d.pair &&
      (joined
        ? item("Not done together", "together-end")
        : isAsked(w)
          ? item(`Stop asking ${d.pair.partner.name}`, "together-end")
          : item(`Done together with ${d.pair.partner.name}`, "together-ask")),
    d.pair &&
      !joined &&
      (w.shared
        ? item("Make private", "unshare-workout")
        : item(`Share with ${d.pair.partner.name}`, "share-workout")),
    item(joined ? "Delete for me" : "Delete", "delete-workout", "menu-danger"),
  ];
}
// What the owner can do with a post. Reached goals follow from activities, and the
// partner's posts are answered below them, so neither has a menu.
function options(d, { type, id, entry }) {
  if (type === "team" || entry.ownerId !== d.me.id) return "";
  const item = menuItem(id);
  const items = {
    workout: () => workoutActions(d, entry),
    together: () => workoutActions(d, entry),
    meal: () => [
      item("Edit", "nutrition-edit"),
      d.pair && item("Make private", "nutrition-private"),
      item("Delete", "nutrition-delete", "menu-danger"),
    ],
    message: () => [
      !isGesture(entry.text) &&
        item(entry.photoId ? "Edit caption" : "Edit", "edit-message"),
      item("Delete", "delete-message", "menu-danger"),
    ],
    checkin: () => [
      entry.date === localDay() && item("Change mood", "share-open"),
      item("Delete", "delete-checkin", "menu-danger"),
    ],
  }[type]?.();
  return items ? postMenu(items, "Options for your post") : "";
}
const messageEditor = ({ id, text, photoId }) =>
  `<form class="form post-editor" data-form="message-edit"><input type="hidden" name="id" value="${e(id)}"><label>${photoId ? "Caption (optional)" : "Message"}<textarea name="text" maxlength="280"${photoId ? "" : " required"}>${e(text)}</textarea></label><div class="actions"><button type="submit" class="solid">Save changes</button><button type="button" class="secondary" data-action="cancel-post-edit">Cancel</button></div></form>`;
// Nobody reacts to an own post, but both can cheer for what they did together.
const canReact = (d, { type, entry }) =>
  Boolean(d.pair) &&
  type !== "team" &&
  (type === "together" || entry.ownerId !== d.me.id);
// The visible way to react, for everyone who does not use the gestures.
function reactButton(d, key) {
  const emoji = ownEmojis(d, key).join(" ");
  return `<button type="button" class="reaction" data-action="react" data-id="${e(key)}" aria-haspopup="dialog" aria-label="${emoji ? `Your reaction: ${e(emoji)}. Change it` : "React"}">${emoji ? `<span aria-hidden="true">${e(emoji)}</span>` : `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20.4 11.5a8.5 8.5 0 1 1-7.9-7.9M8.5 14.5c1.9 2.3 5.1 2.3 7 0M9 10h.01M15 10h.01M19 2.5v6M16 5.5h6"/></svg>`}</button>`;
}
// Reactions, replies and the controls to add them, after an optional lead.
function answers(d, { type, id, entry }, lead = "") {
  if (!d.pair || type === "team") return "";
  const partner = d.pair.partner;
  const all = (d.reactions ?? []).filter(
    (x) => x.postType === type && x.postId === id,
  );
  const replies = all.filter((x) => x.kind === "reply");
  const key = e(postKey({ type, id }));
  const received = all
    .filter((x) => x.kind !== "reply" && x.ownerId !== d.me.id)
    .map((x) => x.emoji);
  return (
    (received.length
      ? `<p class="small post-received"><span class="received">${e(received.join(" "))}</span> ${e(partner.name)} reacted</p>`
      : "") +
    (replies.length
      ? `<ul class="replies">${replies.map((x) => `<li><p><strong>${x.ownerId === d.me.id ? "You" : e(partner.name)}</strong> ${e(x.text)}</p>${x.ownerId === d.me.id ? `<button type="button" class="reply-remove" data-action="remove-reply" data-id="${e(x.id)}" aria-label="Delete your reply">Delete</button>` : ""}</li>`).join("")}</ul>`
      : "") +
    `<div class="post-actions">${lead}${canReact(d, { type, entry }) ? reactButton(d, postKey({ type, id })) : ""}<details class="reply" name="reply" data-entry="reply:${key}"><summary>Reply</summary><form class="form" data-form="reply" data-key="${key}"><input type="hidden" name="id" value="${key}"><label><span class="sr-only">Your reply</span><input name="text" maxlength="280" required autocomplete="off" enterkeyhint="send" placeholder="Write a reply"></label><button type="submit" class="solid">Send</button></form></details>${type === "meal" ? `<button type="button" class="secondary icon-btn" data-action="cook-together" data-id="${e(id)}">Cook together</button>` : ""}</div>`
  );
}
const posts = (d, items, { editingId, workoutForm }) =>
  `<ul class="feed">${items
    .map((item) => {
      const { type, entry, date, at } = item;
      const mine = entry.ownerId === d.me.id;
      const partner = d.pair?.partner ?? { name: "Partner" };
      const person = mine ? d.me : partner;
      const { name } = person;
      const key = e(postKey(item));
      const time = e(postTime(date, at)) + (entry.editedAt ? " · Edited" : "");
      const attributes = `data-post="${key}" tabindex="-1"${canReact(d, item) ? " data-reactable" : ""}`;
      const editing = mine && Boolean(editingId) && entry.id === editingId;
      const menu = editing ? "" : options(d, item);
      if (isSlim(item))
        return `<li><article class="post post-slim" ${attributes}>${avatar(person, mine ? "" : "partner")}<div>${editing ? messageEditor(entry) : `<p><strong>${mine ? "You" : e(name)}</strong> ${e(type === "checkin" ? (moodLabels[entry.mood] ?? entry.mood) : entry.text)}</p>`}${answers(d, item, `<span class="small">${time}</span>`)}</div>${menu}</article></li>`;
      const body = !editing
        ? content[type](entry, d)
        : ["workout", "together"].includes(type)
          ? `<div class="post-editor">${workoutForm(d, entry)}</div>`
          : content[type]({ ...entry, text: "" }, d) + messageEditor(entry);
      const head = ["team", "together"].includes(type)
        ? `${avatar(d.me)}${avatar(partner, "partner")}<div><strong>You and ${e(partner.name)}</strong>`
        : `${avatar(person, mine ? "" : "partner")}<div><strong>${mine ? "You" : e(name)}</strong>`;
      return `<li><article class="post" ${attributes}><div class="post-head">${head}<div class="small">${time}</div></div>${menu}</div>${body}${answers(d, item)}</article></li>`;
    })
    .join("")}</ul>`;
// Current posts. Older ones stay available without competing with the current day.
export function feed(
  d,
  now = new Date(),
  { earlierLimit = 30, ...editor } = {},
) {
  const items = feedItems(d, now);
  const current = items.filter((item) => isCurrent(item, now));
  const earlier = items
    .filter((item) => !isCurrent(item, now))
    .slice(0, earlierLimit);
  return (
    (current.length
      ? posts(d, current, editor)
      : `<section class="feed-empty"><h2>${d.pair ? "Nothing shared yet today" : "Nothing recorded yet today"}</h2><p class="subtext">${d.pair ? "Activities, meals and reached goals appear here once one of you shares them." : "Your activities and meals appear here. Only you can see them."}</p><div class="actions"><a href="#activity" class="btn secondary">Record an activity</a><a href="#nutrition" class="btn secondary">Add a meal</a></div></section>`) +
    (earlier.length
      ? `<details class="earlier-posts" data-entry="earlier-posts"><summary>Earlier posts (${earlier.length})</summary>${posts(d, earlier, editor)}</details>`
      : "")
  );
}

// One line that keeps the next reunion in view.
export function reunionLine(d, now = new Date()) {
  const days = d.pair?.reunionDate ? daysUntil(d.pair.reunionDate, now) : -1;
  if (days < 0) return "";
  return `<a class="reunion-line" href="#plan">${days ? `<strong>${days}</strong> ${days === 1 ? "day" : "days"} until you see each other` : "Today you see each other. Enjoy your time together."}</a>`;
}
// Shown on Sunday for the current week and on Monday for the one before.
export function weekReview(d, now = new Date()) {
  const weekday = now.getDay();
  if (!d.pair || weekday > 1) return "";
  const date = new Date(now);
  if (weekday === 1) date.setDate(date.getDate() - 7);
  const from = localDay(weekStart(date));
  const end = weekStart(date);
  end.setDate(end.getDate() + 7);
  const inside = (x) => x.shared && x.date >= from && x.date < localDay(end);
  const workouts = d.workouts.filter(inside);
  const meals = (d.mealPosts ?? []).filter(inside);
  if (!workouts.length && !meals.length) return "";
  const connected = connectedWeek(d.pair.connectedDays ?? [], date).filter(
    (x) => x.connected,
  ).length;
  const minutes = workouts.reduce((sum, w) => sum + w.minutes, 0);
  const pictures = [...workouts, ...meals]
    .filter((x) => x.photoId)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-6);
  const next = d.dates
    .filter((x) => x.status === "accepted" && Date.parse(x.date) > now)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const figure = (value, label) =>
    `<div><dt>${label}</dt><dd class="value">${value}</dd></div>`;
  return `<section class="week-review" data-section="Your week together"><h2>Your week together</h2><dl class="figures">${figure(connected, connected === 1 ? "Connected day" : "Connected days")}${figure(minutes, "Minutes")}${figure(meals.length, meals.length === 1 ? "Meal" : "Meals")}</dl>${pictures.length ? `<div class="week-photos">${pictures.map((x) => `<img data-photo="${e(x.photoId)}" alt="Photo of ${e(x.kind ?? x.title)}">`).join("")}</div>` : ""}<p class="subtext">${next ? `Next up: ${e(next.title)}, ${e(asDay(localDay(new Date(next.date))))} at ${e(asTime(next.date))}` : `<a href="#plan">Plan something for next week</a>`}</p></section>`;
}
