import {
  calorieLimit,
  correctionFor,
  kcalPerKg,
  lowestLimit,
  maxCorrection,
  toTen,
} from "./calories.mjs";
import { shiftDay } from "./diary.mjs";
import { localDay } from "./domain.mjs";
import { activePlan, judgedDays, nextPace } from "./week.mjs";

// Compares the weight with the planned pace over several weeks and works out what a
// person could change. It never changes anything itself.
// Rules and reasoning: docs/ARCHITECTURE.md, "Weight check".

const gainKg = 0.5;
const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / 864e5;

// The change in kg over the whole period, from a straight line through all entries, so
// that no single one decides. Null without about two entries a week at both ends.
export function trendOver(weights, weeks, today) {
  const length = weeks * 7;
  const start = shiftDay(today, -length);
  const values = weights
    .filter(({ date }) => date >= start && date <= today)
    .map(({ date, kg }) => ({ x: daysBetween(start, date), y: Number(kg) }));
  const xs = values.map(({ x }) => x);
  if (
    new Set(xs).size < weeks * 2 - 1 ||
    Math.min(...xs) > 5 ||
    Math.max(...xs) < length - 5
  )
    return null;
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const x = mean(xs);
  const y = mean(values.map((value) => value.y));
  const slope =
    values.reduce((sum, value) => sum + (value.x - x) * (value.y - y), 0) /
    values.reduce((sum, value) => sum + (value.x - x) ** 2, 0);
  return Math.round(slope * length * 10) / 10;
}

// Whether the diary explains the difference, or the limit was kept.
function diaryOf(options, weeks, today) {
  const { goal } = options;
  const days = judgedDays(options, weeks * 7, null, today);
  const cheat = days.filter((day) => day.state === "cheat");
  const judged = days.filter((day) => ["within", "over"].includes(day.state));
  const eatenDays = days.filter((day) => day.logged);
  const of = weeks * 7 - cheat.length;
  // Cheat days are eaten too, so they count here.
  const eaten = eatenDays.length
    ? toTen(
        eatenDays.reduce((sum, day) => sum + day.eaten, 0) / eatenDays.length,
      )
    : null;
  return {
    logged: judged.length,
    of,
    eaten,
    cheat: cheat.some((day) => day.logged),
    gaps: judged.length < (of * 2) / 3,
    over: eaten > goal.energy * 1.05,
    under: eaten !== null && goal.energy - eaten >= 100,
  };
}

// Null when all is well or too little is known, `{last}` when it is time to weigh
// oneself, and otherwise the difference with its options.
export function weightCheck(options, today = localDay()) {
  const plan = activePlan(options);
  const { person, workouts } = options;
  const newest = person.weights[0];
  if (!plan?.pace || !newest) return null;
  const { kg } = newest;
  const goalKg = person.me.weightGoalKg ?? null;
  const expected = calorieLimit({ ...plan, kg }, { goalKg });
  // No weight loss is planned any more.
  if (["underweight", "reached"].includes(expected.held)) return null;
  const last = daysBetween(newest.date, today);
  if (last > 4) return { last };

  const { weeks } = plan;
  const start = shiftDay(today, -weeks * 7);
  const from = [plan.since, plan.measuredFrom ?? ""].sort().at(-1);
  if (from > start || (plan.quietUntil ?? "") > today) return null;
  const change = trendOver(person.weights, weeks, today);
  if (change === null) return null;
  const planned = expected.pace * weeks;
  // A limit held at the lowest amount can leave next to nothing to lose.
  const losing = expected.pace >= 0.1;
  const kind =
    change >= gainKg
      ? "gain"
      : losing && -change < planned / 2
        ? "slow"
        : // The first week of a new limit mostly loses water.
          -change > planned * 1.5 &&
            -change - planned >= 0.25 * weeks &&
            from <= shiftDay(start, -7)
          ? "fast"
          : null;
  if (!kind) return null;

  const diary = diaryOf(options, weeks, today);
  const cause =
    kind === "fast"
      ? !diary.gaps && diary.under
        ? "under"
        : "limit"
      : diary.gaps
        ? "gaps"
        : diary.over
          ? "over"
          : "limit";
  const explained = ["gaps", "over"].includes(cause);
  // The person has just decided to keep the goal although it is often exceeded.
  if (explained && plan.keptOn > shiftDay(today, -14)) return null;

  const daily = (Math.abs(change + planned) * kcalPerKg) / (weeks * 7);
  const step = toTen(Math.min(200, Math.max(100, daily)));
  const currentMinutes = person.me.personalGoalMinutes ?? null;
  // What the person does now, plus the extra sessions, but never below their own goal.
  const active =
    workouts
      .filter(({ date }) => date > start && date <= today)
      .reduce((sum, { minutes }) => sum + minutes, 0) / weeks;
  const raised = (sessions) =>
    Math.min(
      10080,
      Math.max(currentMinutes ?? 0, Math.round(active / 5) * 5 + sessions * 30),
    );
  const possible = (limit) =>
    Math.abs(correctionFor({ ...plan, kg }, limit)) <= maxCorrection;
  const lower = (by) => {
    const limit = Math.max(lowestLimit(plan), plan.limit - by);
    return plan.limit - limit >= 50 && possible(limit) ? limit : null;
  };
  // Half an hour of running or cycling uses about 3 kcal per kg.
  const sessions = Math.min(4, Math.max(2, Math.round((step * 7) / (3 * kg))));
  const half = Math.ceil(sessions / 2);
  const slower = nextPace(plan, kg, goalKg);
  const less = lower(step);
  const partly = lower(toTen(step / 2));
  const minutes = currentMinutes;
  const choices = explained
    ? [{ id: "log" }, slower && { id: "slower", ...slower }]
    : kind === "fast"
      ? [
          cause === "limit" &&
            possible(plan.limit + step) && {
              id: "more",
              limit: plan.limit + step,
              minutes,
            },
        ]
      : [
          less && { id: "less", limit: less, minutes },
          {
            id: "move",
            limit: plan.limit,
            minutes: raised(sessions),
            sessions,
          },
          partly && {
            id: "both",
            limit: partly,
            minutes: raised(half),
            sessions: half,
          },
        ];
  return {
    kind,
    change,
    planned: Math.round(planned * 10) / 10,
    weeks,
    cause,
    ...diary,
    options: [...choices.filter(Boolean), { id: "keep" }],
  };
}
