import { asDay, escape as e, localDay, own } from "./domain.mjs";
import { formatKm } from "./track.mjs";

// An activity both did consists of one entry per person. These helpers show the two as
// one, and ask whether they belong together.
export const isJoined = (w) => w.together === "joined";
export const isAsked = (w) => w.together === "asked";

// The entry of the other person, once both have confirmed.
export const otherEntry = (d, w) =>
  isJoined(w)
    ? (d.workouts.find(
        (x) => x.togetherId === w.togetherId && x.ownerId !== w.ownerId,
      ) ?? null)
    : null;

// All photos of an activity with the person who added them, unless both are the same.
export function albumOf(d, w) {
  const other = otherEntry(d, w);
  const photos = (entry, by = "") =>
    (entry.photoIds ?? [entry.photoId].filter(Boolean)).map((id) => ({
      id,
      by,
    }));
  return other
    ? [...photos(w, "You"), ...photos(other, d.pair.partner.name)]
    : photos(w);
}

export const entryFigures = (w) =>
  `<div class="post-figures"><span class="big">${e(w.minutes)} <small>min</small></span>${w.meters ? `<span class="big">${formatKm(w.meters)} <small>km</small></span>` : ""}</div>`;
// One column per person, because everyone has an own time and distance.
export const bothFigures = (d, w) =>
  `<div class="both">${[
    ["You", w],
    [d.pair.partner.name, otherEntry(d, w)],
  ]
    .map(
      ([name, entry]) =>
        `<div><p class="small">${e(name)}</p>${entryFigures(entry)}</div>`,
    )
    .join("")}</div>`;

const button = (text, action, id, cls = "secondary") =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}">${e(text)}</button>`;
const facts = (w) =>
  [
    `${w.minutes} min`,
    w.meters && `${formatKm(w.meters)} km`,
    w.date === localDay() ? "Today" : asDay(w.date),
  ]
    .filter(Boolean)
    .join(" · ");
const card = (title, body, actions) =>
  `<section class="hint" data-section="Together"><h2>${e(title)}</h2>${body}<div class="actions">${actions}</div></section>`;

// Activities the partner waits for an answer about.
export const togetherRequests = (d) =>
  d.pair
    ? d.workouts.filter((w) => w.ownerId === d.pair.partner.id && isAsked(w))
    : [];
function request(d, w) {
  const { name } = d.pair.partner;
  const free = own(d, d.workouts).filter((x) => !isJoined(x));
  const matched = (d.togetherMatches ?? []).find(
    (x) => x.partnerWorkoutId === w.id,
  )?.workoutId;
  const best = free.find((x) => x.id === matched);
  // Another entry of that day can be the same activity under a different type.
  const others = best ? [] : free.filter((x) => x.date === w.date).slice(0, 2);
  const combine = (x, cls) =>
    button(
      `Combine with my ${x.kind}, ${x.minutes} min`,
      "together-yes",
      `${w.id}|${x.id}`,
      cls,
    );
  const hidden = [best, ...others].some((x) => x && !x.shared);
  return card(
    `${name}: Did we do this together?`,
    `<p><strong>${e(w.kind)}</strong> · ${e(facts(w))}</p>${w.note ? `<p>${e(w.note)}</p>` : ""}<p class="note">Both of you can then edit it and add photos. ${best ? "Your own time stays as it is." : "A new entry starts with the same time, which you can change."}${hidden ? ` Combining shares your entry with ${e(name)}.` : ""}</p>`,
    (best ? combine(best, "solid") : "") +
      button(
        best ? "Add as a new activity" : "Yes, add it for me",
        "together-yes",
        w.id,
        best ? "secondary" : "solid",
      ) +
      others.map((x) => combine(x)).join("") +
      button("No", "together-no", w.id),
  );
}
// Two entries that look like the same activity, and nobody has asked yet.
function suggestion(d, { workoutId, partnerWorkoutId }) {
  const mine = d.workouts.find((w) => w.id === workoutId);
  const theirs = d.workouts.find((w) => w.id === partnerWorkoutId);
  if (!mine || !theirs || isAsked(mine) || isAsked(theirs)) return "";
  const { name } = d.pair.partner;
  return card(
    "Did you do this together?",
    `<p><strong>${e(mine.kind)}</strong> · You ${e(facts(mine))}<br>${e(name)} ${e(facts(theirs))}</p><p class="note">Two entries become one, with the photos of both. ${mine.shared ? "" : "This also shares yours. "}${e(name)} has to confirm.</p>`,
    button(`Yes, ask ${name}`, "together-ask", mine.id, "solid") +
      button("No", "together-no", theirs.id),
  );
}
export const togetherQuestions = (d) =>
  d.pair
    ? [
        ...togetherRequests(d).map((w) => request(d, w)),
        ...(d.togetherMatches ?? []).map((x) => suggestion(d, x)),
      ]
        .filter(Boolean)
        .slice(0, 3)
        .join("")
    : "";

// The choice while saving. Asking the partner about an activity also shares it.
export const togetherChoice = (partner, checked = false) =>
  `<label class="check"><input type="checkbox" name="together"${checked ? " checked" : ""}><span>We did this together<br><span class="field-hint">Shares it and asks ${e(partner)} to confirm. Then both of you can edit it and add photos.</span></span></label>`;
