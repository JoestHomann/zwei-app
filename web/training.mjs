import { inWeek, localDay, weekStart } from "./domain.mjs";
import {
  areas,
  equipment,
  exercises,
  isExercise,
  places,
  unitOf,
} from "./exercises.mjs";

// The rules of the training plan. Everything follows from the settings and the saved
// workouts, so the same history always gives the same next workout.

export const levels = {
  new: "New to it",
  some: "Some experience",
  regular: "I train regularly",
};
export const dayChoices = [2, 3, 4];
export const minuteChoices = [20, 30, 45, 60];
export const feels = {
  easy: "Too easy",
  right: "Just right",
  hard: "Too hard",
};
export const planWeeks = 6;

const subset = (list, all) =>
  Array.isArray(list) &&
  new Set(list).size === list.length &&
  list.every((x) => typeof x === "string" && Object.hasOwn(all, x));
export const isTrainingPlan = (p) =>
  dayChoices.includes(p?.days) &&
  minuteChoices.includes(p.minutes) &&
  typeof p.level === "string" &&
  Object.hasOwn(levels, p.level) &&
  subset(p.equipment, equipment) &&
  subset(p.avoid, areas) &&
  (p.place === undefined ||
    (typeof p.place === "string" && Object.hasOwn(places, p.place))) &&
  (p.excluded === undefined ||
    (Array.isArray(p.excluded) && p.excluded.every(isExercise)));
const inGym = (plan) => plan.place === "gym";

// Versions of one movement from easy to hard, and where each level starts.
const ladders = {
  squat: [
    ["squat", "pause-squat", "skater-squat"],
    [0, 0, 1],
  ],
  lunge: [
    ["split-squat", "reverse-lunge", "lunge-knee"],
    [0, 1, 2],
  ],
  bridge: [
    ["bridge", "march-bridge", "single-bridge"],
    [0, 1, 2],
  ],
  hinge: [
    ["hip-hinge", "single-hinge"],
    [0, 0, 1],
  ],
  push: [
    ["wall-push-up", "knee-push-up", "push-up", "pause-push-up"],
    [0, 1, 2],
  ],
  overhead: [
    ["down-dog", "pike-push-up"],
    [0, 0, 1],
  ],
  back: [
    ["cobra-lift", "superman", "superman-pull"],
    [0, 1, 2],
  ],
  posture: [
    ["table-top", "reverse-plank"],
    [0, 0, 1],
  ],
  core: [
    ["heel-taps", "dead-bug", "leg-lowering"],
    [0, 1, 2],
  ],
  plank: [
    ["knee-plank", "plank", "plank-leg-lift"],
    [0, 1, 2],
  ],
  side: [
    ["knee-side-plank", "side-plank"],
    [0, 0, 1],
  ],
  balance: [["bird-dog"], [0, 0, 0]],
  climbers: [["climbers"], [0, 0, 0]],
  calf: [
    ["calf-raise", "single-calf-raise"],
    [0, 0, 1],
  ],
  "pull-up": [
    ["bar-hang", "slow-pull-up", "pull-up"],
    [0, 1, 2],
  ],
  goblet: [["goblet-squat"], [0, 0, 0]],
  "band-squat": [["band-squat"], [0, 0, 0]],
  row: [["row"], [0, 0, 0]],
  "band-row": [["band-row"], [0, 0, 0]],
  press: [["press"], [0, 0, 0]],
  "band-press": [["band-press"], [0, 0, 0]],
  deadlift: [["deadlift"], [0, 0, 0]],
  "band-deadlift": [["band-deadlift"], [0, 0, 0]],
  // In the gym the weight grows instead of the version.
  ...Object.fromEntries(
    Object.keys(exercises)
      .filter((id) => exercises[id].gym)
      .map((id) => [id, [[id], [0, 0, 0]]]),
  ),
};
const ladderOf = Object.fromEntries(
  Object.entries(ladders).flatMap(([name, [rungs]]) =>
    rungs.map((id) => [id, name]),
  ),
);
// What a place in the workout is for, and the ladders that can fill it, best first.
const slots = {
  squat: ["goblet", "band-squat", "squat"],
  lunge: ["lunge"],
  hinge: ["deadlift", "band-deadlift", "hinge", "bridge"],
  bridge: ["bridge"],
  push: ["push"],
  press: ["press", "band-press", "overhead"],
  pull: ["pull-up", "row", "band-row", "back"],
  back: ["band-row", "row", "back"],
  posture: ["posture", "back"],
  core: ["core"],
  plank: ["plank"],
  side: ["side"],
  balance: ["balance"],
  climbers: ["climbers"],
  calf: ["calf"],
};
// In the gym the first free choice counts, the others are for a machine that is taken.
const gymSlots = {
  squat: ["leg-press", "barbell-squat", "leg-extension", "dumbbell-lunge"],
  knee: ["leg-extension", "dumbbell-lunge", "leg-press", "barbell-squat"],
  hinge: ["leg-curl", "barbell-deadlift", "back-extension", "hip-thrust"],
  hip: ["cable-kickback", "hip-thrust", "back-extension", "leg-curl", "bridge"],
  chest: ["chest-press", "bench-press", "dumbbell-bench", "incline-press"],
  incline: ["incline-press", "dumbbell-bench", "chest-press", "assisted-dip"],
  pulldown: ["lat-pulldown", "assisted-pull-up", "straight-arm-pulldown"],
  row: ["cable-row", "machine-row", "one-arm-row", "barbell-row"],
  shoulders: ["shoulder-press", "dumbbell-press"],
  rear: ["face-pull", "machine-row", "posture"],
  biceps: ["cable-curl", "dumbbell-curl"],
  triceps: ["pushdown", "overhead-extension"],
  core: ["cable-crunch", "core"],
  plank: ["plank", "core"],
  side: ["side"],
  balance: ["balance"],
  calf: ["calf-machine", "seated-calf", "calf"],
};
const legSlots = ["squat", "lunge", "hinge", "bridge", "calf", "knee", "hip"];
const days = {
  "full-a": [
    "Full body A",
    ["squat", "push", "hinge", "pull", "core", "side", "calf"],
  ],
  "full-b": [
    "Full body B",
    ["lunge", "press", "bridge", "back", "plank", "balance", "climbers"],
  ],
  "upper-a": [
    "Upper body A",
    ["push", "pull", "press", "core", "posture", "plank", "side"],
  ],
  "lower-a": [
    "Legs and core A",
    ["squat", "bridge", "side", "calf", "hinge", "balance", "core"],
  ],
  "upper-b": [
    "Upper body B",
    ["press", "back", "push", "plank", "posture", "climbers", "core"],
  ],
  "lower-b": [
    "Legs and core B",
    ["lunge", "hinge", "core", "calf", "squat", "side", "balance"],
  ],
};
// Takes the place of movements that were left out.
const spare = [
  "core",
  "balance",
  "bridge",
  "back",
  "side",
  "plank",
  "calf",
  "squat",
];
const gymDays = {
  "full-a": [
    "squat",
    "chest",
    "pulldown",
    "hinge",
    "shoulders",
    "core",
    "calf",
  ],
  "full-b": ["knee", "row", "incline", "hip", "rear", "plank", "biceps"],
  "upper-a": [
    "chest",
    "pulldown",
    "shoulders",
    "row",
    "triceps",
    "biceps",
    "core",
  ],
  "lower-a": ["squat", "hinge", "hip", "calf", "core", "knee", "side"],
  "upper-b": [
    "row",
    "incline",
    "pulldown",
    "shoulders",
    "rear",
    "biceps",
    "triceps",
  ],
  "lower-b": ["knee", "hip", "hinge", "calf", "plank", "squat", "balance"],
};
const gymSpare = [
  "core",
  "plank",
  "row",
  "pulldown",
  "hip",
  "hinge",
  "calf",
  "triceps",
  "biceps",
  "side",
  "balance",
];
const spareOf = (plan) => (inGym(plan) ? gymSpare : spare);
// The ladders for a movement. Experienced people begin with free weights.
const optionsOf = (plan, slot) => {
  const options = (inGym(plan) ? gymSlots : slots)[slot] ?? [];
  if (!inGym(plan) || plan.level !== "regular") return options;
  const free = (name) => Boolean(exercises[ladders[name][0][0]].free);
  return [...options].sort((a, b) => free(b) - free(a));
};
export const isTrainingDay = (key) =>
  typeof key === "string" && Object.hasOwn(days, key);
export const dayTitle = (key) => days[key][0];
const rotation = (plan) =>
  plan.days === 4
    ? ["upper-a", "lower-a", "upper-b", "lower-b"]
    : ["full-a", "full-b"];

const allowed = (plan, id) => {
  const { needs, avoid, gym } = exercises[id];
  return (
    !plan.excluded?.includes(id) &&
    (!gym || inGym(plan)) &&
    (!needs || (!inGym(plan) && plan.equipment.includes(needs))) &&
    !avoid.some((area) => plan.avoid.includes(area))
  );
};
const rungsOf = (plan, ladder) =>
  ladders[ladder][0].filter((id) => allowed(plan, id));
// The next easier (-1) or harder (1) version that this person can do, or null.
export function otherVersion(plan, id, direction) {
  const all = ladders[ladderOf[id]][0];
  const from = all.indexOf(id);
  const others = all.filter(
    (other, i) => (i - from) * direction > 0 && allowed(plan, other),
  );
  return (direction > 0 ? others[0] : others.at(-1)) ?? null;
}

const setsOf = ({ minutes, level }) =>
  minutes === 60
    ? level === "new"
      ? 3
      : 4
    : minutes === 20 || (minutes === 30 && level === "new")
      ? 2
      : 3;
// With the rest. Heavier weights need a longer one.
const minutesPerSet = (plan) => (inGym(plan) ? 2.25 : 1.75);
export const restSeconds = (id) => (exercises[id].gym ? 90 : 60);
const countOf = (plan) =>
  Math.min(
    7,
    Math.max(
      4,
      Math.floor((plan.minutes - 2) / (setsOf(plan) * minutesPerSet(plan))),
    ),
  );
const estimate = (plan, items) =>
  Math.round(
    2 +
      items.reduce((sum, { sets }) => sum + sets.length, 0) *
        minutesPerSet(plan),
  );

const stepOf = ({ hold }) => (hold ? 5 : 1);
const daysBetween = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
const same = (reps, count) => Array(count).fill(reps);
// Fewer sets than last time keep the first ones, more repeat the weakest.
const fit = (reps, count) => [
  ...reps.slice(0, count),
  ...same(Math.min(...reps), Math.max(0, count - reps.length)),
];
const missed = ({ reps, target }) => reps.some((n, i) => n < target[i]);
// The start of a version that is new for this person.
export const firstSets = (id, count) => same(exercises[id].reps[0], count);

// The next heavier (1) or lighter (-1) weight, about a tenth when "quick", or null if
// there is none. An assisted machine gets harder with less weight.
function nextWeight({ plus, bar }, kg, way, quick = false) {
  if (!plus || !kg) return null;
  const size = Math.abs(plus);
  const amount = quick
    ? Math.max(size, Math.round((kg * 0.1) / size) * size)
    : size;
  const next = Math.round((kg + way * Math.sign(plus) * amount) * 100) / 100;
  return next < (bar ? 20 : size) || next > 500 ? null : next;
}
const fewer = (reps, step, least) =>
  reps.map((n) =>
    Math.max(least, Math.min(n - step, Math.round((n * 0.8) / step) * step)),
  );

// What to do today, from what was done before. "past" holds { date, ...entry }, newest first.
function prescribe(plan, ladder, past, count, today) {
  const rungs = rungsOf(plan, ladder);
  const [last, before] = past;
  if (!last) {
    const start = ladders[ladder][1][Object.keys(levels).indexOf(plan.level)];
    const wanted = ladders[ladder][0][start];
    const id =
      rungs.findLast(
        (rung) =>
          ladders[ladder][0].indexOf(rung) <=
          ladders[ladder][0].indexOf(wanted),
      ) ?? rungs[0];
    return {
      exercise: id,
      sets: firstSets(id, count),
      first: true,
      ...(exercises[id].start
        ? { kg: exercises[id].start[Object.keys(levels).indexOf(plan.level)] }
        : {}),
      why: "First time. ZWEI starts light and adjusts to your feedback.",
    };
  }
  const id = last.exercise;
  const x = exercises[id];
  const [low, high] = x.reps;
  const step = stepOf(x);
  const floor = Math.min(low, step);
  const done = fit(last.reps, count).map((n) =>
    Math.min(high, Math.max(floor, n)),
  );
  const result = (sets, why, exercise = id, kg = last.kg) => ({
    exercise,
    sets,
    why,
    ...(exercise === id && kg ? { kg } : {}),
  });
  const less = () => fewer(done, step, floor);
  if (daysBetween(last.date, today) > 14)
    return result(less(), "You had a break, so we start a little lower.");

  const easier = otherVersion(plan, id, -1);
  const harder = otherVersion(plan, id, 1);
  if (last.feel === "hard") {
    const again =
      before?.exercise === id && before.feel === "hard" && missed(before);
    if (again && missed(last)) {
      const lighter = nextWeight(x, last.kg, -1, true);
      if (lighter)
        return result(
          same(low, count),
          `It was hard twice, so today it is ${x.plus < 0 ? "more help" : "less weight"}.`,
          id,
          lighter,
        );
      if (!easier)
        return result(
          less(),
          "It was hard twice, so today is a little shorter.",
        );
      const [from, to] = exercises[easier].reps;
      const unit = stepOf(exercises[easier]);
      const middle = Math.round((from + to) / 2 / unit) * unit;
      return result(
        same(middle, count),
        "It was hard twice. This version lets you build up again.",
        easier,
      );
    }
    return result(done, "It was hard last time, so we repeat it.");
  }
  const top = done.every((n) => n >= high);
  const heavier =
    top || last.feel === "easy"
      ? nextWeight(x, last.kg, 1, last.feel === "easy")
      : null;
  if (heavier)
    return result(
      same(low, count),
      `${top ? "You reached the top of the range" : "It felt easy"}, so today it is ${x.plus < 0 ? "less help" : "more weight"}.`,
      id,
      heavier,
    );
  if (top) {
    // After a step back, the harder version returns only once this one feels easy.
    const steppedBack =
      before &&
      ladders[ladderOf[id]][0].indexOf(before.exercise) >
        ladders[ladderOf[id]][0].indexOf(id);
    if (harder && (!steppedBack || last.feel === "easy"))
      return result(
        firstSets(harder, count),
        "You reached the top of the last version. Time for a harder one.",
        harder,
      );
    if (x.needs === "weights" || x.plus > 0)
      return result(
        same(low, count),
        "You reached the top. Take a little more weight today.",
      );
    if (x.needs === "band")
      return result(
        same(low, count),
        "You reached the top. Take a stronger band or hold it shorter.",
      );
    return result(done, "You are at the top of this exercise. Keep it up.");
  }
  if (last.feel === "easy")
    return result(
      done.map((n) => Math.min(high, n + step)),
      "It felt easy, so every set gets a little more.",
    );
  const weakest = done.indexOf(Math.min(...done));
  return result(
    done.map((n, i) => (i === weakest ? n + step : n)),
    `It felt right, so one set gets ${step === 1 ? "one more" : "5 seconds more"}.`,
  );
}

const newestFirst = (sessions) =>
  [...sessions].sort(
    (a, b) =>
      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
// A long run or ride today or yesterday.
const longOuting = (activities, today) =>
  activities.some(
    ({ kind, date, minutes, meters }) =>
      ["Running", "Cycling"].includes(kind) &&
      daysBetween(date, today) >= 0 &&
      daysBetween(date, today) <= 1 &&
      (minutes >= 60 || (meters ?? 0) >= 10000),
  );

// What was done on a ladder, newest first. The last version of a workout counts most.
const pastOf = (history, ladder, fits) =>
  history.flatMap(({ date, entries }) =>
    entries
      .filter(({ exercise }) => ladderOf[exercise] === ladder && fits(exercise))
      .reverse()
      .map((entry) => ({ date, ...entry })),
  );

// The workout that comes next.
export function nextWorkout(
  plan,
  sessions,
  { now = new Date(), activities = [] } = {},
) {
  const today = localDay(now);
  const history = newestFirst(sessions);
  const order = rotation(plan);
  const lastDay = history.find(({ day }) => order.includes(day))?.day;
  const key = order[(order.indexOf(lastDay) + 1) % order.length];
  const sets = setsOf(plan);
  const count = countOf(plan);
  const tiredLegs = longOuting(activities, today);
  const used = new Set();
  const items = [];
  const movements = inGym(plan) ? gymDays[key] : days[key][1];
  for (const slot of [...movements, ...spareOf(plan)]) {
    if (items.length === count) break;
    const ladder = optionsOf(plan, slot).find(
      (name) => !used.has(name) && rungsOf(plan, name).length,
    );
    if (!ladder) continue;
    used.add(ladder);
    const past = pastOf(history, ladder, (id) => allowed(plan, id));
    const item = { slot, ...prescribe(plan, ladder, past, sets, today) };
    if (tiredLegs && legSlots.includes(slot)) {
      item.sets = item.sets.slice(0, -1);
      item.why = "One set less for your legs after your long run or ride.";
    }
    items.push(item);
  }
  return {
    day: key,
    title: dayTitle(key),
    items,
    minutes: estimate(plan, items),
  };
}

// Another exercise for the same purpose, or null. A taken machine goes to the next choice
// and comes back after the last one. An excluded exercise may also become another version
// or, if nothing else is left, another movement.
export function replaceItem(plan, sessions, items, index, now = new Date()) {
  const { exercise, slot, sets, tried = [] } = items[index];
  const excluded = !allowed(plan, exercise);
  const others = items
    .filter((_, i) => i !== index)
    .map((x) => ladderOf[x.exercise]);
  const seen = [...tried, ladderOf[exercise]];
  const free = (names, not) =>
    names.find(
      (name) =>
        !others.includes(name) &&
        !not.includes(name) &&
        rungsOf(plan, name).length,
    );
  const options = optionsOf(plan, slot);
  const ladder = excluded
    ? (free([ladderOf[exercise], ...options], tried) ??
      free(
        spareOf(plan).flatMap((name) => optionsOf(plan, name)),
        tried,
      ))
    : (free(options, seen) ?? free(options, [ladderOf[exercise]]));
  if (!ladder) return null;
  const past = pastOf(newestFirst(sessions), ladder, (id) => allowed(plan, id));
  return {
    slot,
    ...prescribe(plan, ladder, past, sets.length, localDay(now)),
    tried: seen.includes(ladder) ? [] : seen,
  };
}

// Feedback in the middle of an exercise changes the sets that are left. Returns the items
// that take the place of this one (two if the version changes after the first set) and a
// message. "goal" keeps what was planned, so the next workout knows it was too much.
export function adjust(plan, item, feedback) {
  const { exercise, sets, done, kg, slot } = item;
  const x = exercises[exercise];
  const step = stepOf(x);
  const high = x.reps[1];
  const left = sets.slice(done.length);
  const harder = feedback === "easy";
  const base = {
    ...item,
    goal: item.goal ?? sets,
    // More weight or reps already answer "too easy", so it must not count twice.
    feel: harder ? "right" : "hard",
  };
  const now = (list) =>
    list.every((n) => n === list[0]) ? list[0] : list.join(", ");
  const reps = (list) => ({
    items: [{ ...base, sets: [...sets.slice(0, done.length), ...list] }],
    message: `${harder ? "More" : "Fewer"} for you: ${now(list)} ${unitOf(x)} from now on.`,
  });
  if (feedback !== "reps") {
    const weight = nextWeight(x, kg, harder ? 1 : -1, true);
    if (weight)
      return {
        items: [{ ...base, kg: weight }],
        message: `Set it to ${weight} kg from now on.`,
      };
    const other = otherVersion(plan, exercise, harder ? 1 : -1);
    if (other && (!harder || left.every((n) => n >= high))) {
      const version = {
        slot,
        exercise: other,
        sets: firstSets(other, left.length),
        done: [],
        why: `${harder ? "A harder" : "An easier"} version after your feedback.`,
      };
      return {
        items: done.length
          ? [{ ...base, sets: sets.slice(0, done.length) }, version]
          : [version],
        message: `${harder ? "Harder" : "Easier"} version: ${exercises[other].name}.`,
      };
    }
  }
  if (!harder) {
    const less = fewer(left, step, step);
    return less.some((n, i) => n < left[i])
      ? reps(less)
      : { items: [base], message: "Noted. Stop the set whenever you need to." };
  }
  const more = left.map((n) => Math.max(n, Math.min(high, n + 2 * step)));
  return more.some((n, i) => n > left[i])
    ? reps(more)
    : {
        items: [{ ...base, feel: "easy" }],
        message: "Noted. ZWEI plans more for next time.",
      };
}

// What the same exercises look like next time, shown after a workout.
export function nextTime(plan, entries, sessions, now = new Date()) {
  const today = localDay(now);
  const history = [{ date: today, entries }, ...newestFirst(sessions)];
  const shown = new Set();
  return entries.flatMap(({ exercise }) => {
    const ladder = ladderOf[exercise];
    if (shown.has(ladder) || !rungsOf(plan, ladder).length) return [];
    shown.add(ladder);
    const past = pastOf(history, ladder, (id) => allowed(plan, id));
    return [prescribe(plan, ladder, past, setsOf(plan), today)];
  });
}

// Where the person stands in the six weeks and in this week.
export function trainingProgress(plan, sessions, now = new Date()) {
  const start = weekStart(new Date(plan.started + "T12:00:00"));
  const week =
    Math.max(0, Math.round((weekStart(now) - start) / (7 * 864e5))) + 1;
  return {
    week: Math.min(week, planWeeks),
    finished: week > planWeeks,
    done: sessions.filter(({ date }) => inWeek(date, now)).length,
    goal: plan.days,
  };
}
