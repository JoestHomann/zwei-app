import { escape as e } from "./domain.mjs";

export const heart = "❤️";
const quick = [heart, "😂", "😮", "😢", "👏", "🔥"];
const holdTime = 450;
const doubleTapTime = 300;
// How far a finger may move while it still counts as resting on one spot.
const slack = 10;
const tapDistance = 40;
// A photo is a button, but reacts like the rest of its post.
const photoButton = '[data-action="photo-open"]';

const isOwn = (d, key) => (x) =>
  x.kind !== "reply" &&
  x.ownerId === d.me.id &&
  `${x.postType}|${x.postId}` === key;
// One emoji per post. Reactions from before that rule can still be two.
export const ownEmojis = (d, key) =>
  (d.reactions ?? []).filter(isOwn(d, key)).map((x) => x.emoji);
export function withReaction(d, key, emoji) {
  const [postType, postId] = key.split("|");
  const others = d.reactions.filter((x) => !isOwn(d, key)(x));
  return emoji
    ? [
        ...others,
        {
          ownerId: d.me.id,
          postType,
          postId,
          kind: "heart",
          emoji,
          text: null,
        },
      ]
    : others;
}

// Finds emojis whose name or keywords contain a word starting with each typed word.
// An emoji typed with the keyboard of the phone finds itself.
export function findEmojis(groups, query) {
  const typed = query.trim().toLowerCase();
  if (!typed) return groups;
  const words = typed.split(/\s+/);
  const plain = (text) => text.replaceAll("\ufe0f", "");
  return groups
    .map(({ name, emojis }) => ({
      name,
      emojis: emojis.filter(([emoji, label, tags]) => {
        const text = ` ${label} ${tags}`.toLowerCase();
        return (
          plain(emoji) === plain(typed) ||
          words.every((word) => text.includes(" " + word))
        );
      }),
    }))
    .filter(({ emojis }) => emojis.length);
}

// Double tap for a heart, touch and hold for a choice of emojis, as in a chat.
export function createReactions({ root, posts, read, react }) {
  let key = null,
    groups = null,
    press = null,
    lastTap = null,
    doubled = false,
    held = false,
    waiting = null;

  const choice = (emoji, label) =>
    `<button type="button" class="emoji" data-emoji="${e(emoji)}" aria-pressed="${ownEmojis(read(), key).includes(emoji)}"${label ? ` aria-label="${e(label)}"` : ""}>${e(emoji)}</button>`;

  function open(postKey, { x, y }) {
    if (!read() || root.open) return;
    key = postKey;
    // The own reaction is always part of the row, so it can be taken back there.
    const row = [...new Set([...ownEmojis(read(), key), ...quick])].slice(
      0,
      quick.length,
    );
    root.classList.remove("share");
    root.setAttribute("aria-label", "React to this post");
    root.innerHTML = `<div class="reaction-row">${row.map((emoji) => choice(emoji)).join("")}<button type="button" class="emoji emoji-more" data-more aria-label="More emojis"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button></div>`;
    root.showModal();
    // Above the finger, so that the hand does not cover it, and always on the screen.
    const { width, height } = root.getBoundingClientRect();
    const margin = 12;
    const above = y - height - 16;
    root.style.left = `${Math.max(margin, Math.min(x - width / 2, innerWidth - width - margin))}px`;
    root.style.top = `${above < margin + 48 ? Math.min(y + 24, innerHeight - height - margin) : above}px`;
  }

  const list = (found) =>
    found.length
      ? found
          .map(
            ({ name, emojis }) =>
              `<h3>${e(name)}</h3><div class="emoji-grid">${emojis.map(([emoji, label]) => choice(emoji, label)).join("")}</div>`,
          )
          .join("")
      : `<p class="subtext" role="status">No emoji found. Try another word.</p>`;
  async function openAll() {
    root.style.left = root.style.top = "";
    root.classList.add("share");
    root.innerHTML = `<div class="emoji-search"><div class="row"><h2 tabindex="-1">Choose an emoji</h2><button type="button" class="secondary icon-btn" data-cancel>Cancel</button></div><label><span class="sr-only">Search emojis</span><input type="search" placeholder="Search, for example strong" autocomplete="off" autocapitalize="off" enterkeyhint="search"></label></div><div class="emoji-list" aria-live="polite"><p class="subtext">Loading emojis …</p></div>`;
    // Not the search field, because the keyboard would cover the list.
    root.querySelector("h2").focus();
    const area = root.querySelector(".emoji-list");
    try {
      ({ groups } = await import("./vendor/emojis.mjs"));
    } catch {
      area.innerHTML = `<p class="subtext">The emojis could not be loaded. Check your connection and try again.</p>`;
      return;
    }
    if (!area.isConnected || !read()) return;
    area.removeAttribute("aria-live");
    area.innerHTML = list(
      findEmojis(groups, root.querySelector("input").value),
    );
  }
  function choose(emoji) {
    const chosen = key;
    const taken = ownEmojis(read(), chosen).includes(emoji);
    root.close();
    react(chosen, taken ? null : emoji);
    [...posts.querySelectorAll('[data-action="react"]')]
      .find((button) => button.dataset.id === chosen)
      ?.focus({ preventScroll: true });
  }
  root.addEventListener("click", ({ target }) => {
    if (target === root || target.closest("[data-cancel]")) return root.close();
    if (target.closest("[data-more]")) return openAll();
    const button = target.closest("[data-emoji]");
    if (button && read()) choose(button.dataset.emoji);
  });
  root.addEventListener("input", ({ target }) => {
    if (!groups || !read()) return;
    root.querySelector(".emoji-list").innerHTML = list(
      findEmojis(groups, target.value),
    );
    root.scrollTop = 0;
  });

  function burst({ x, y }) {
    const mark = document.createElement("span");
    mark.className = "heart-burst";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = heart;
    mark.style.left = `${x}px`;
    mark.style.top = `${y}px`;
    document.body.append(mark);
    setTimeout(() => mark.remove(), 800);
  }
  function like(postKey, point) {
    const loved = ownEmojis(read(), postKey).includes(heart);
    if (!loved) burst(point);
    react(postKey, loved ? null : heart);
  }

  const release = () => {
    clearTimeout(press?.timer);
    press = null;
  };
  posts.addEventListener("pointerdown", (event) => {
    release();
    doubled = false;
    clearTimeout(waiting);
    const post = event.target.closest("[data-reactable]");
    if (
      !post ||
      !event.isPrimary ||
      event.button ||
      event.target.closest(
        `a,button:not(${photoButton}),input,label,summary,textarea,select,form`,
      )
    ) {
      lastTap = null;
      return;
    }
    const point = { x: event.clientX, y: event.clientY };
    press = {
      ...point,
      key: post.dataset.post,
      timer: setTimeout(() => {
        const { key } = press;
        press = lastTap = null;
        held = true;
        open(key, point);
      }, holdTime),
    };
  });
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  posts.addEventListener("pointermove", (event) => {
    if (
      press &&
      distance(press, { x: event.clientX, y: event.clientY }) > slack
    ) {
      release();
      lastTap = null;
    }
  });
  posts.addEventListener("pointerup", (event) => {
    if (!press) return;
    const tap = {
      key: press.key,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
    };
    release();
    const double =
      lastTap?.key === tap.key &&
      tap.time - lastTap.time < doubleTapTime &&
      distance(lastTap, tap) < tapDistance;
    lastTap = double ? null : tap;
    doubled = double;
    if (!double || !read()) return;
    // A double click with a mouse also selects a word.
    getSelection()?.removeAllRanges();
    like(tap.key, tap);
  });
  // Scrolling and zooming take over the touch.
  posts.addEventListener("pointercancel", () => {
    release();
    lastTap = null;
  });
  // Lifting the finger after holding must not count as a tap on what is below it. Not
  // every browser sends that click, so the next real tap is never swallowed.
  document.addEventListener("pointerdown", () => (held = false), true);
  for (const type of ["pointerup", "pointercancel"])
    document.addEventListener(
      type,
      () => setTimeout(() => (held = false), 100),
      true,
    );
  document.addEventListener(
    "click",
    (event) => {
      if (!held) return;
      held = false;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
  // Android opens its own menu for a held photo.
  posts.addEventListener("contextmenu", (event) => {
    if (press || held) event.preventDefault();
  });

  return {
    open,
    // Runs the action of a photo once it is clear that no second tap follows. Posts
    // without reactions, and a keyboard, do not have to wait.
    afterTap(event, action) {
      clearTimeout(waiting);
      if (doubled) return;
      if (!event.detail || !event.target.closest("[data-reactable]"))
        return action();
      waiting = setTimeout(action, doubleTapTime);
    },
    close() {
      clearTimeout(waiting);
      if (root.open) root.close();
    },
  };
}
