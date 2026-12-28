// The daily calorie limit, calculated the same way for the preview and on the server.
// Sources and reasoning: docs/ARCHITECTURE.md, "Calorie limit".

export const sexes = {
  female: "Female",
  male: "Male",
  unspecified: "Prefer not to say",
};
// Resting needs differ by a fixed amount. Without an answer the middle is used.
const sexOffset = { female: -161, male: 5, unspecified: -78 };
// The lowest limit ZWEI sets when losing weight. The higher one applies without an answer.
const lowest = { female: 1200, male: 1500, unspecified: 1500 };

// Factors on the resting needs for a usual day, and what regular exercise adds to them.
export const days = {
  sitting: { label: "Mostly sitting", factor: 1.4 },
  mixed: { label: "Sitting, standing and walking", factor: 1.6 },
  standing: { label: "Mostly on my feet", factor: 1.8 },
  physical: { label: "Hard physical work", factor: 2 },
};
export const exercise = {
  rarely: { label: "Rarely", factor: 0 },
  some: { label: "2 to 3 days a week", factor: 0.15 },
  often: { label: "4 or more days a week", factor: 0.3 },
};
// Kilograms a week.
export const paces = {
  0: "Keep my weight",
  0.25: "0.25 kg",
  0.5: "0.5 kg",
  0.75: "0.75 kg",
};
const kcalPerKg = 7700;
const healthyBmi = 18.5;

// The formula was developed with adults from the age of 19.
export const birthYears = (year = new Date().getFullYear()) => ({
  min: year - 100,
  max: year - 19,
});
export const heights = { min: 120, max: 230 };
export const weightRange = { min: 20, max: 500 };

const within = (value, { min, max }) =>
  Number.isFinite(value) && value >= min && value <= max;
export const isPlan = (plan, year) =>
  Object.hasOwn(sexes, plan.sex) &&
  Object.hasOwn(days, plan.day) &&
  Object.hasOwn(exercise, plan.exercise) &&
  typeof plan.pace === "number" &&
  Object.hasOwn(paces, plan.pace) &&
  Number.isInteger(plan.birthYear) &&
  within(plan.birthYear, birthYears(year)) &&
  Number.isInteger(plan.heightCm) &&
  within(plan.heightCm, heights) &&
  within(plan.kg, weightRange);

const toTen = (value) => Math.round(value / 10) * 10;

// `held` says why the limit is higher than the chosen pace would make it.
export function calorieLimit(
  { sex, birthYear, heightCm, day, exercise: active, pace, kg },
  { goalKg = null, year = new Date().getFullYear() } = {},
) {
  const resting =
    10 * kg + 6.25 * heightCm - 5 * (year - birthYear) + sexOffset[sex];
  const need = toTen(resting * (days[day].factor + exercise[active].factor));
  const leanest = Math.min(kg, goalKg ?? kg) / (heightCm / 100) ** 2;
  const keep = (held) => ({ need, limit: need, pace: 0, held });
  if (!pace) return keep(null);
  if (leanest < healthyBmi) return keep("underweight");
  if (goalKg !== null && kg <= goalKg) return keep("reached");
  const wanted = toTen(need - (pace * kcalPerKg) / 7);
  // Someone who needs less than the lowest limit is never told to eat more than that.
  const limit = Math.min(need, Math.max(lowest[sex], wanted));
  return {
    need,
    limit,
    pace: limit > wanted ? ((need - limit) * 7) / kcalPerKg : pace,
    held: limit > wanted ? "lowest" : null,
  };
}
