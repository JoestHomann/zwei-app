import { calorieLimit, paces } from "./calories.mjs";
import { dayTotal, firstDay, mealNutrition, shiftDay } from "./diary.mjs";
import { localDay, smoothedWeights } from "./domain.mjs";
import { suggestRecipes } from "./suggestions.mjs";

// How the last days went against the daily goal. One day over it is never a failed
// plan: there is no streak to lose and nothing to make up for the next day.

// A plan counts only while its limit is still the daily goal.
export const activePlan = ({ goal, person }) =>
  person.caloriePlan?.limit === goal.energy ? person.caloriePlan : null;

// The complete days before today, oldest first. A day without entries, with a meal of
// unknown energy or with less than half of the goal is not fully logged. It is neither
// within the goal nor over it.
export function judgedDays({ posts, goal, cheatDays }, count, since, today) {
  const dates = posts.map((post) => post.date);
  const start = [
    shiftDay(today, -count),
    dates.reduce((a, b) => (a < b ? a : b), today),
    since ?? "",
    firstDay(posts) ?? "",
  ].reduce((a, b) => (a > b ? a : b));
  const days = [];
  for (let date = start; date < today; date = shiftDay(date, 1)) {
    const { meals, unknown, energy } = dayTotal(posts, date);
    const eaten = Math.round(energy);
    const logged = meals > 0 && !unknown && eaten >= goal.energy / 2;
    days.push({
      date,
      eaten,
      logged,
      state: cheatDays.includes(date)
        ? "cheat"
        : !logged
          ? "open"
          : eaten > goal.energy
            ? "over"
            : "within",
    });
  }
  return days;
}
const average = (days) =>
  days.length
    ? Math.round(days.reduce((sum, day) => sum + day.eaten, 0) / days.length)
    : null;

export function weekReview(options, today = localDay()) {
  const { goal, person } = options;
  const plan = activePlan(options);
  const days = judgedDays(options, 7, plan?.since, today);
  const count = (state) => days.filter((day) => day.state === state).length;
  const judged = days.filter((day) => ["within", "over"].includes(day.state));
  const kg = person.weights[0]?.kg;
  // Two days say nothing about a week.
  const enough = judged.length >= 3;
  // Cheat days are eaten too, so they count in a comparison with what someone uses.
  const everything = average(days.filter((day) => day.logged));
  const need = plan && kg ? calorieLimit({ ...plan, kg }).need : null;
  return {
    days: days.length - count("cheat"),
    within: count("within"),
    open: count("open"),
    cheat: count("cheat"),
    average: enough ? average(judged) : null,
    // What a person uses in a day, when they ate less than that on average.
    belowNeed: enough && need && everything < need ? need : null,
    yesterday:
      days.at(-1)?.state === "over" ? days.at(-1).eaten - goal.energy : null,
    goal: goal.energy,
  };
}

// After two weeks that were mostly over the goal, the goal was too strict. Returns the
// next slower pace that allows more, or null.
export function slowerPace(options, today = localDay()) {
  const plan = activePlan(options);
  const { person } = options;
  const kg = person.weights[0]?.kg;
  if (!plan?.pace || !kg) return null;
  const since = [plan.since, plan.keptOn ?? ""].sort().at(-1);
  const judged = judgedDays(options, 14, since, today).filter((day) =>
    ["within", "over"].includes(day.state),
  );
  const over = judged.filter((day) => day.state === "over").length;
  if (judged.length < 10 || over * 2 <= judged.length) return null;
  return nextPace(plan, kg, person.me.weightGoalKg);
}
// The next slower pace that allows more than the current limit, or null.
export function nextPace(plan, kg, goalKg = null) {
  const slower = Object.keys(paces)
    .map(Number)
    .filter((pace) => pace < plan.pace)
    .sort((a, b) => b - a);
  for (const pace of slower) {
    const { limit } = calorieLimit({ ...plan, kg, pace }, { goalKg });
    if (limit > plan.limit) return { pace, limit };
  }
  return null;
}

// The change of the smoothed weight over about two weeks, or null when the entries are
// too few or too old to say anything.
export function weightChange(weights, today = localDay()) {
  const values = smoothedWeights(weights);
  const last = values.at(-1);
  if (values.length < 3 || last.date < shiftDay(today, -14)) return null;
  const from =
    values.findLast((value) => value.date <= shiftDay(last.date, -14)) ??
    values[0];
  const days = Math.round(
    (Date.parse(last.date) - Date.parse(from.date)) / 864e5,
  );
  return days < 7
    ? null
    : { days, kg: Math.round((last.trend - from.trend) * 10) / 10 };
}

// Protein and fiber keep a person full for longer.
export function fillingRecipe({ goal, person, ...options }) {
  return suggestRecipes({ ...options, userId: person.me.id }).find((recipe) => {
    const { energy, protein } = mealNutrition(recipe.items);
    return (
      recipe.kind === "main" &&
      protein >= 25 &&
      recipe.fiber >= 8 &&
      energy <= goal.energy / 2
    );
  });
}
