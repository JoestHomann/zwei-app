import { inWeek, localDay, weekStart } from "./domain.mjs";
import { areas, equipment, exercises } from "./exercises.mjs";

// The rules of the training plan. Everything follows from the settings and the saved
// workouts, so the same history always gives the same next workout.

export const levels = {
  new: "New to it",
  some: "Some experience",
  regular: "I train regularly",
};
export const dayChoices = [2, 3, 4];
export const minuteChoices = [20, 30, 45];
export const feels = { easy: "Easy", right: "Right", hard: "Hard" };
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
  subset(p.avoid, areas);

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
const legSlots = ["squat", "lunge", "hinge", "bridge", "calf"];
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
export const isTrainingDay = (key) =>
  typeof key === "string" && Object.hasOwn(days, key);
export const dayTitle = (key) => days[key][0];
const rotation = (plan) =>
  plan.days === 4
    ? ["upper-a", "lower-a", "upper-b", "lower-b"]
    : ["full-a", "full-b"];

const allowed = (plan, id) => {
  const { needs, avoid } = exercises[id];
  return (
    (!needs || plan.equipment.includes(needs)) &&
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
  minutes === 20 || (minutes === 30 && level === "new") ? 2 : 3;
const minutesPerSet = 1.75;
const countOf = (plan) =>
  Math.min(
    7,
    Math.max(
      4,
      Math.floor((plan.minutes - 2) / (setsOf(plan) * minutesPerSet)),
    ),
  );
export const estimate = (items) =>
  Math.round(
    2 + items.reduce((sum, { sets }) => sum + sets.length, 0) * minutesPerSet,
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
      why: "First time. Start light and see how it feels.",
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
  const result = (sets, why, exercise = id) => ({
    exercise,
    sets,
    why,
    ...(exercise === id && last.kg ? { kg: last.kg } : {}),
  });
  const less = () =>
    done.map((n) => Math.max(floor, Math.round((n * 0.8) / step) * step));
  if (daysBetween(last.date, today) > 14)
    return result(less(), "You had a break, so we start a little lower.");

  const easier = otherVersion(plan, id, -1);
  const harder = otherVersion(plan, id, 1);
  if (last.feel === "hard") {
    const again =
      before?.exercise === id && before.feel === "hard" && missed(before);
    if (again && missed(last)) {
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
  if (done.every((n) => n >= high)) {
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
    if (x.needs === "weights")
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
      ["Run", "Cycling"].includes(kind) &&
      daysBetween(date, today) >= 0 &&
      daysBetween(date, today) <= 1 &&
      (minutes >= 60 || (meters ?? 0) >= 10000),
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
  for (const slot of [...days[key][1], ...spare]) {
    if (items.length === count) break;
    const ladder = slots[slot].find(
      (name) => !used.has(name) && rungsOf(plan, name).length,
    );
    if (!ladder) continue;
    used.add(ladder);
    const past = history.flatMap(({ date, entries }) =>
      entries
        .filter(
          ({ exercise }) =>
            ladderOf[exercise] === ladder && allowed(plan, exercise),
        )
        .map((entry) => ({ date, ...entry })),
    );
    const item = prescribe(plan, ladder, past, sets, today);
    if (tiredLegs && legSlots.includes(slot)) {
      item.sets = item.sets.slice(0, -1);
      item.why = "One set less for your legs after your long run or ride.";
    }
    items.push(item);
  }
  return { day: key, title: dayTitle(key), items, minutes: estimate(items) };
}

// What the same exercises look like next time, shown after a workout.
export function nextTime(plan, entries, sessions, now = new Date()) {
  const today = localDay(now);
  const history = newestFirst(sessions);
  return entries.map((entry) => {
    const ladder = ladderOf[entry.exercise];
    const past = history.flatMap(({ date, entries: list }) =>
      list
        .filter(({ exercise }) => ladderOf[exercise] === ladder)
        .map((x) => ({ date, ...x })),
    );
    return prescribe(
      plan,
      ladder,
      [{ date: today, ...entry }, ...past],
      setsOf(plan),
      today,
    );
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
