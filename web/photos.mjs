import { escape as e } from "./domain.mjs";

// Photos in one message or meal, as on the server.
export const maxPhotos = 10;
const maxShown = 4;

// The photos of an entry, optionally with the person who added them.
export const photosOf = (entry, by = "") =>
  (entry.photoIds ?? [entry.photoId].filter(Boolean)).map((id) => ({ id, by }));

// One large photo with up to three small ones beside it, however many there are. A tap
// opens all of them in full. The app loads each image once it comes into view.
export function album(photos, title) {
  if (!photos.length) return "";
  const total = photos.length;
  const names = photos.map(
    ({ by }, i) =>
      `Photo${total > 1 ? ` ${i + 1} of ${total}` : ""} of ${title}${by ? `, by ${by}` : ""}`,
  );
  const shown = photos.slice(0, maxShown);
  const hidden = total - shown.length;
  const all = photos.map(({ id, by }, i) => ({ id, by, name: names[i] }));
  return `<div class="album" data-count="${shown.length}" data-album="${e(JSON.stringify(all))}"${total > 1 ? ` role="group" aria-label="${total} photos of ${e(title)}"` : ""}>${shown
    .map(
      ({ id }, i) =>
        `<button type="button" class="post-photo" data-action="photo-open" data-id="${i}" aria-haspopup="dialog"><img data-photo="${e(id)}" alt="${e(names[i])}">${hidden && i === maxShown - 1 ? `<span class="album-more">+${hidden}<span class="sr-only"> more</span></span>` : ""}</button>`,
    )
    .join("")}</div>`;
}

export const isNewPhoto = (photo) => photo.startsWith("data:");
// The photos chosen for an entry, each with a button to remove it. A photo is either
// new, as a data URL, or the ID of a saved one.
export function photoPicker(photos, { input, remove }) {
  const add = (cls, label) =>
    `<label class="${cls} file-button"><span data-photo-label>${label}</span><input type="file" accept="image/*" multiple ${input}></label>`;
  if (!photos.length) return add("btn secondary full", "Add photos");
  return `<div><ul class="photo-picker" aria-label="Your photos">${photos
    .map(
      (photo, i) =>
        `<li><div class="post-photo"><img ${isNewPhoto(photo) ? "src" : "data-photo"}="${e(photo)}" alt="Your photo ${i + 1}"></div><button type="button" class="photo-remove" data-action="${remove}" data-id="${i}" aria-label="Remove photo ${i + 1}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m7 7 10 10M17 7 7 17"/></svg></button></li>`,
    )
    .join(
      "",
    )}${photos.length < maxPhotos ? `<li>${add("photo-add", "Add more")}</li>` : ""}</ul>${photos.length > 1 ? '<p class="field-hint">The first photo is shown large.</p>' : ""}</div>`;
}

// Shows photos in full, one per page, to swipe through.
export function createPhotoViewer({ root, load }) {
  let photos = [],
    current = -1;
  const arrow = (step, label, path) =>
    `<button type="button" class="viewer-step" data-step="${step}" aria-label="${label}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></button>`;
  root.innerHTML = `<div class="viewer-bar"><p role="status"></p><button type="button" class="icon-btn" data-close>Close</button></div><ul></ul>${arrow(-1, "Previous photo", "m15 5-7 7 7 7")}${arrow(1, "Next photo", "m9 5 7 7-7 7")}`;
  const row = root.querySelector("ul"),
    status = root.querySelector("p"),
    steps = [...root.querySelectorAll("[data-step]")];

  function show(index) {
    if (index === current || !photos[index]) return;
    current = index;
    const { by } = photos[index];
    status.textContent = [
      photos.length > 1 && `${index + 1} of ${photos.length}`,
      by,
    ]
      .filter(Boolean)
      .join(" · ");
    [...row.children].forEach((page, i) => {
      page.inert = i !== index;
      // The photos next to it are ready before the swipe.
      const image = page.querySelector("img:not([data-loading])");
      if (!image || Math.abs(i - index) > 1) return;
      image.dataset.loading = "";
      load(image);
    });
    for (const button of steps)
      button.hidden = !photos[index + Number(button.dataset.step)];
  }
  const move = (step) => {
    if (photos[current + step])
      row.scrollTo({ left: (current + step) * row.clientWidth });
  };
  row.addEventListener("scroll", () => {
    if (root.open && row.clientWidth)
      show(Math.round(row.scrollLeft / row.clientWidth));
  });
  root.addEventListener("keydown", ({ key }) => {
    if (key === "ArrowLeft") move(-1);
    if (key === "ArrowRight") move(1);
  });
  root.addEventListener("click", ({ target }) => {
    if (target.closest("[data-close]")) return root.close();
    const step = target.closest("[data-step]");
    if (step) move(Number(step.dataset.step));
  });
  root.addEventListener("close", () => {
    photos = [];
    current = -1;
    row.replaceChildren();
    status.textContent = "";
  });

  return {
    open(next, index) {
      if (root.open || !next.length) return;
      photos = next;
      row.innerHTML = photos
        .map(
          ({ id, name }) =>
            `<li><img data-photo="${e(id)}" alt="${e(name)}"></li>`,
        )
        .join("");
      root.showModal();
      root.querySelector("[data-close]").focus();
      row.scrollTo({ left: index * row.clientWidth, behavior: "instant" });
      show(index);
    },
    close: () => root.open && root.close(),
  };
}
