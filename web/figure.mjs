import { escape as e } from "./domain.mjs";
import { drawings } from "./exercise-poses.mjs";
import { exercises } from "./exercises.mjs";

const drawn = (id) => ({ ...exercises[id], ...drawings[id] });

// Draws the figure of an exercise and moves it. Bones keep their length: only hips,
// shoulders, hands and feet are given, elbows and knees follow from them.
const bones = { upperArm: 28, forearm: 27, thigh: 44, shin: 43 };
const footShape = [11, 3];

const mix = (from, to, t) =>
  from.map((value, i) => value + (to[i] - value) * t);
const at = (point) => point.map((n) => Math.round(n * 10) / 10).join(" ");
const length = ([x, y]) => Math.hypot(x, y) || 1;
// The joint between two bones, and the end of the second one if it is out of reach.
export function joint(from, to, first, second, side) {
  const [x, y] = [to[0] - from[0], to[1] - from[1]];
  const distance = length([x, y]);
  const reach = Math.min(distance, first + second - 0.01);
  const along = (first ** 2 - second ** 2 + reach ** 2) / (2 * reach);
  const out = Math.sqrt(Math.max(0, first ** 2 - along ** 2)) * side;
  const [ux, uy] = [x / distance, y / distance];
  return [
    [from[0] + ux * along - uy * out, from[1] + uy * along + ux * out],
    [from[0] + ux * reach, from[1] + uy * reach],
  ];
}
// What a pose does not name follows from the rest: the far side copies the near one.
const complete = (x, p) => {
  const foot = p.t ?? x.foot ?? footShape;
  return {
    ...p,
    b: p.b ?? p.a,
    g: p.g ?? p.f,
    d: p.d ?? [p.s[0] - p.h[0], p.s[1] - p.h[1]],
    t: foot,
    u: p.u ?? foot,
  };
};
export function poseAt(x, phase) {
  const count = x.poses.length;
  const steps = x.loop ? count : count - 1;
  const position = Math.min(Math.max(phase, 0) * steps, steps - 1e-6);
  const index = Math.floor(position);
  const from = complete(x, x.poses[index]);
  const to = complete(x, x.poses[(index + 1) % count]);
  return Object.fromEntries(
    Object.keys(from).map((key) => [
      key,
      mix(from[key], to[key] ?? from[key], position - index),
    ]),
  );
}
const line = (cls, width, ...points) =>
  `<path class="${cls}" stroke-width="${width}" d="M${points.map(at).join(" ")}"/>`;
const ring = (point, size, hole) =>
  `<circle class="fg-body-fill" cx="${point[0].toFixed(1)}" cy="${point[1].toFixed(1)}" r="${size}"/><circle class="fg-hole" cx="${point[0].toFixed(1)}" cy="${point[1].toFixed(1)}" r="${hole}"/>`;

// A figure of lines: joints are small rings, and what works is orange.
export function drawing(x, phase) {
  const q = poseAt(x, phase);
  const colour = (part) => (x.hot.includes(part) ? "fg-work" : "fg-body");
  const arm = (hand, shift) => {
    const shoulder = [q.s[0] + shift, q.s[1]];
    const target = [hand[0] + shift, hand[1]];
    return [
      shoulder,
      ...joint(shoulder, target, bones.upperArm, bones.forearm, x.elbow ?? 1),
    ];
  };
  const leg = (foot, direction, shift) => {
    const hip = [q.h[0] + shift, q.h[1]];
    const ankle = [foot[0] + shift, foot[1]];
    const [knee, end] = q.k
      ? [[q.k[0] + shift, q.k[1]], ankle]
      : joint(hip, ankle, bones.thigh, bones.shin, -1);
    return [hip, knee, end, [end[0] + direction[0], end[1] + direction[1]]];
  };
  const size = length(q.d);
  const head = [q.s[0] + (q.d[0] / size) * 21, q.s[1] + (q.d[1] / size) * 21];
  const [near, limb] = [arm(q.a, 0), leg(q.f, q.t, 0)];
  return (
    `<path class="fg-floor" d="M8 163.5H232"/>` +
    (x.scene?.(q) ?? "") +
    line("fg-far", 4, ...arm(q.b, 4)) +
    line("fg-far", 4, ...leg(q.g, q.u, 4)) +
    line(colour("torso"), 6, q.s, q.h) +
    (x.hot.includes("chest")
      ? line("fg-work", 6, q.s, mix(q.s, q.h, 0.4))
      : "") +
    line(colour("leg"), 6, limb[0], limb[1]) +
    line(colour("shin"), 6, limb[1], limb[2]) +
    line("fg-body", 5, limb[2], limb[3]) +
    line("fg-body", 5, q.s, head) +
    ring(head, 11.5, 7) +
    line(colour("arm"), 6, ...near) +
    [limb[1], near[1], q.s].map((point) => ring(point, 4.5, 2)).join("") +
    (x.hot.includes("hip")
      ? line("fg-work", 13, q.h, [q.h[0] + 0.1, q.h[1]])
      : ring(q.h, 4.5, 2)) +
    (x.gear?.(q) ?? "")
  );
}

// The most telling moment, for lists and for people who prefer no motion.
const stillPhase = (x) => (x.loop ? 1 / x.poses.length : 1);
const box = (x) => {
  const top = Math.min(
    ...x.poses
      .map((p) => complete(x, p))
      .flatMap((p) => {
        const head = p.s[1] + (p.d[1] / length(p.d)) * 21 - 14;
        return [head, p.a[1] - 12, p.b[1] - 12, p.f[1] - 14, p.g[1] - 14];
      }),
  );
  return Math.round(top);
};
// A still picture for a list, always in the same frame so that sizes compare.
export const thumbnail = (id) => {
  const x = drawn(id);
  return `<svg class="figure figure-small" viewBox="0 -26 240 196" aria-hidden="true">${drawing(x, stillPhase(x))}</svg>`;
};
// A pause stays until the person plays again, also on the next exercise.
let paused = false;
const pauseLabel = () => (paused ? "Play animation" : "Pause animation");
// The moving picture. It can be paused, and shows start and end instead of motion for
// people who have asked their device for less of it.
export const figure = (id) => {
  const x = drawn(id);
  const top = Math.min(box(x), 62);
  const frame = `0 ${top} 240 ${170 - top}`;
  const picture = (phase, cls, extra = "") =>
    `<svg class="figure ${cls}" viewBox="${frame}" aria-hidden="true"${extra}>${drawing(x, phase)}</svg>`;
  return `<div class="stage"><div class="stage-moving">${picture(0, "", ` data-figure="${e(id)}"`)}<button type="button" class="stage-pause${paused ? " is-paused" : ""}" data-figure-pause aria-label="${pauseLabel()}"></button></div><div class="stage-still" role="img" aria-label="${e(x.name)}: start and end position">${picture(0, "")}${picture(stillPhase(x), "")}</div></div>`;
};

const ease = (t) => t * t * (3 - 2 * t);
const smooth = (time, start, duration) =>
  ease(Math.min(1, Math.max(0, (time - start) / duration)));
// Down slowly, a short stop, up a little faster. Held positions stay longer.
export function phaseAt(x, ms) {
  if (x.loop) {
    const count = x.poses.length;
    const position = (ms / x.loop) % count;
    const index = Math.floor(position);
    return Math.min(
      (index + smooth(position - index, 0, 0.8)) / count,
      0.99999,
    );
  }
  const [down, stay, up] = x.hold
    ? [1200, 4000, 900]
    : x.pause
      ? [2000, 2000, 1000]
      : [1700, 350, 1100];
  const time = ms % (400 + down + stay + up);
  return time < 400 + down + stay
    ? smooth(time, 400, down)
    : 1 - smooth(time, 400 + down + stay, up);
}
// Moves every visible figure on the page. One clock keeps going across renders.
export function animateFigures(root = document) {
  const less = matchMedia("(prefers-reduced-motion: reduce)");
  let elapsed = 0;
  let last = 0;
  root.addEventListener("click", ({ target }) => {
    if (!target.closest?.("[data-figure-pause]")) return;
    paused = !paused;
    for (const button of root.querySelectorAll("[data-figure-pause]")) {
      button.setAttribute("aria-label", pauseLabel());
      button.classList.toggle("is-paused", paused);
    }
  });
  function frame(now) {
    requestAnimationFrame(frame);
    const step = Math.min(100, now - last);
    last = now;
    if (paused || less.matches) return;
    elapsed += step;
    for (const svg of root.querySelectorAll("svg[data-figure]")) {
      if (svg.checkVisibility && !svg.checkVisibility()) continue;
      const x = drawn(svg.dataset.figure);
      svg.innerHTML = drawing(x, phaseAt(x, elapsed));
    }
  }
  requestAnimationFrame(frame);
}
