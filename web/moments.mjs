import {
  escape as e,
  isGesture,
  localDay,
  moodLabels,
  nudgeText,
} from "./domain.mjs";
import { newSubmissionId } from "./drafts.mjs";
import { avatar, feedItems, isCurrent, postKey, postTime } from "./feed.mjs";
import { albumOf, otherEntry } from "./together.mjs";
import { formatKm } from "./track.mjs";

// What is being shared. It survives a new rendering and a lost connection, and the
// identifier keeps a retry from sending the same moment twice.
export const newShare = () => ({
  id: newSubmissionId(),
  open: false,
  text: "",
  photo: null,
});
export const hasShare = (share) => Boolean(share?.photo || share?.text.trim());

const isPost = ({ type, entry }) =>
  ["meal", "workout", "together", "goal"].includes(type) ||
  Boolean(entry.photoId);
const isMessage = ({ type, entry }) =>
  type === "message" && !isGesture(entry.text);
const mood = ({ entry }) => e(moodLabels[entry.mood] ?? entry.mood);
const quote = (text) => `<span class="tile-quote">${text}</span>`;
const figure = (value, unit, label) =>
  `<span class="big">${value} <small>${unit}</small></span><strong>${e(label)}</strong>`;
// What fills a tile when the moment has no photo.
const words = {
  meal: (x) => quote(e(x.title)),
  workout: (x) =>
    x.meters
      ? figure(formatKm(x.meters), "km", x.kind)
      : figure(e(x.minutes), "min", x.kind),
  goal: () =>
    `<span class="goal-check" aria-hidden="true">✓</span>${quote("Weekly goal reached")}`,
  message: (x) => quote(e(x.text)),
};
const captions = {
  meal: (x) => x.title,
  workout: (x) => `${x.kind}, ${x.minutes} min`,
  message: (x) => x.text,
};
words.together = words.workout;
captions.together = captions.workout;
// What was done together belongs to both, each with the own time and photo.
function itemsOf(d, person, items) {
  return items.flatMap((item) => {
    if (item.type !== "together")
      return item.entry.ownerId === person.id ? [item] : [];
    const entry =
      person.id === d.me.id ? item.entry : otherEntry(d, item.entry);
    const photoId = entry.photoId ?? albumOf(d, entry)[0]?.id ?? null;
    return [{ ...item, entry: { ...entry, photoId } }];
  });
}
function tile(d, person, items, empty) {
  const theirs = itemsOf(d, person, items);
  // A quick message does not cover the photo or workout it follows.
  const moment = theirs.find(isPost) ?? theirs.find(isMessage);
  const checkin = theirs.find((x) => x.type === "checkin");
  const shown = moment ?? checkin;
  const { photoId } = moment?.entry ?? {};
  const caption = photoId ? captions[moment.type](moment.entry) : "";
  const mine = person.id === d.me.id;
  const content = photoId
    ? `<img data-photo="${e(photoId)}" alt="Photo of ${e(caption || "a shared moment")}">`
    : moment
      ? words[moment.type](moment.entry)
      : checkin && quote(mood(checkin));
  return `<li class="tile"><div class="tile-head">${avatar(person, mine ? "" : "partner")}<div><strong>${mine ? "You" : e(person.name)}</strong><span class="small">${shown ? e(postTime(shown.date, shown.at)) : "Nothing yet today"}</span></div></div>${
    shown
      ? `<button type="button" class="tile-frame" data-action="show-post" data-id="${e(postKey(shown))}">${content}</button>`
      : `<div class="tile-frame tile-empty">${empty}</div>`
  }${caption ? `<p class="tile-caption">${e(caption)}</p>` : ""}${moment && checkin ? `<p class="small tile-mood">${mood(checkin)}</p>` : ""}</li>`;
}
// Both people side by side, the partner first: how they are and what they shared last.
export function youTwo(d, now = new Date()) {
  const { partner } = d.pair;
  const items = feedItems(d, now).filter((x) => isCurrent(x, now));
  const nudged = items.some(
    (x) =>
      x.type === "message" &&
      x.entry.ownerId === d.me.id &&
      x.entry.text === nudgeText,
  );
  return `<section class="you-two" aria-label="You two today"><ul>${tile(
    d,
    partner,
    items,
    nudged
      ? `<p>You sent a nudge 👋</p>`
      : `<p>Let ${e(partner.name)} know you are thinking of them.</p><button type="button" class="secondary" data-action="nudge">Send a nudge</button>`,
  )}${tile(
    d,
    d.me,
    items,
    `<p>How is your day?</p><button type="button" class="secondary" data-action="share-open">Share</button>`,
  )}</ul></section>`;
}
// One place for a photo, a message or a mood.
export function shareSheet(d, share = newShare(), now = new Date()) {
  const name = e(d.pair.partner.name);
  const current = d.checkins.find(
    (x) => x.ownerId === d.me.id && x.date === localDay(now),
  )?.mood;
  const photo = share.photo
    ? `<div class="post-photo"><img src="${e(share.photo)}" alt="Your photo"></div><button type="button" class="secondary full" data-action="share-photo-remove">Remove photo</button>`
    : `<label class="btn secondary full file-button">Add a photo<input type="file" accept="image/*" data-share-photo></label>`;
  return `<button type="button" class="primary share-open" data-action="share-open" aria-label="Share something" aria-haspopup="dialog"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button><dialog id="share" class="share" aria-labelledby="share-title"><div class="share-body"><div class="row"><h2 id="share-title">Share with ${name}</h2><button type="button" class="secondary icon-btn" data-action="share-close">Close</button></div><p class="share-problem" role="alert" data-share-problem></p><form class="form" data-form="moment" data-submission-id="${e(share.id)}">${photo}<label>${share.photo ? "Caption (optional)" : "Message"}<textarea name="text" maxlength="280"${share.photo ? "" : " required"} placeholder="${share.photo ? "What are we looking at?" : "I'm proud of you!"}">${e(share.text)}</textarea></label><button type="submit" class="primary full">Share</button></form><h3 id="share-mood">Or just your mood</h3><div class="share-moods" role="group" aria-labelledby="share-mood">${Object.entries(
    moodLabels,
  )
    .map(
      ([value, label]) =>
        `<button type="button" class="${value === current ? "selected" : "secondary"}" data-action="checkin" data-id="${value}" aria-pressed="${value === current}">${e(label)}</button>`,
    )
    .join("")}</div></div></dialog>`;
}
