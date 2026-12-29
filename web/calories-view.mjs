import {
  birthYears,
  calorieLimit,
  correctionOf,
  days,
  exercise,
  heights,
  isPlan,
  paces,
  sexes,
  weightRange,
} from "./calories.mjs";
import { escape as e, formatNumber } from "./domain.mjs";

const labels = (options) =>
  Object.entries(options).map(([value, { label }]) => [value, label]);
const select = (label, name, options, chosen) =>
  `<label>${label}<select name="${name}" required><option value="">Choose</option>${options
    .map(
      ([value, text]) =>
        `<option value="${value}"${value === chosen ? " selected" : ""}>${e(text)}</option>`,
    )
    .join("")}</select></label>`;
const number = (label, name, { min, max }, value, mode = "numeric") =>
  `<label>${label}<input name="${name}" type="number" required min="${min}" max="${max}" step="${mode === "decimal" ? "any" : 1}" inputmode="${mode}" value="${e(value ?? "")}"></label>`;

// The plan as entered in the form.
export const enteredPlan = (values) => ({
  sex: values.sex,
  birthYear: Number(values.birthYear),
  heightCm: Number(values.heightCm),
  day: values.day,
  exercise: values.exercise,
  pace: values.pace === undefined ? null : Number(values.pace),
  kg: Number(values.kg),
  weeks: values.fourWeeks ? 4 : 3,
});
const reasons = {
  underweight:
    "Your weight or goal weight is below the healthy range for your height, so this limit keeps your weight.",
  reached: "You have reached your goal weight, so this limit keeps it.",
};
function explanation({ need, limit, pace, held }) {
  if (held === "lowest")
    return limit === need
      ? "ZWEI does not go lower than this, so this limit keeps your weight."
      : `ZWEI does not go lower than this. Expect about ${pace.toFixed(2)} kg a week.`;
  if (held) return reasons[held];
  return pace ? `About ${pace} kg a week.` : "This keeps your weight.";
}
export function limitPreview(plan, goalKg, saved) {
  if (!isPlan(plan)) return "Fill in all fields to see your limit.";
  const correction = correctionOf(plan, saved);
  const result = calorieLimit({ ...plan, correction }, { goalKg });
  return `<span class="big">${formatNumber(result.limit)} <small>kcal a day</small></span><span>You use about ${formatNumber(result.need)} kcal a day. ${explanation(result)}${correction ? ` This includes ${formatNumber(Math.abs(correction))} kcal ${correction < 0 ? "less" : "more"} because of your weight trend.` : ""}</span>`;
}
export function calorieForm(d, name, submit) {
  const saved = d.caloriePlan;
  const kg = d.weights[0]?.kg;
  return `<form class="form calorie-form" data-form="${name}"><div class="split">${number("Weight (kg)", "kg", weightRange, kg, "decimal")}${number("Height (cm)", "heightCm", heights, saved?.heightCm)}${number("Year of birth", "birthYear", birthYears(), saved?.birthYear)}${select("Sex", "sex", Object.entries(sexes), saved?.sex)}</div>${select("Your usual day", "day", labels(days), saved?.day)}${select("Exercise, 30 to 60 minutes", "exercise", labels(exercise), saved?.exercise)}<fieldset class="kinds"><legend>Weight loss per week</legend>${Object.entries(
    paces,
  )
    .map(
      ([value, label]) =>
        `<label class="kind"><input type="radio" name="pace" value="${value}" required${Number(value) === saved?.pace ? " checked" : ""}><span>${label}</span></label>`,
    )
    .join(
      "",
    )}</fieldset><label class="check"><input type="checkbox" name="fourWeeks"${saved?.weeks === 4 ? " checked" : ""}><span>Compare my weight over 4 weeks instead of 3<br><span class="field-hint">Better if your cycle affects your weight.</span></span></label><p class="limit-preview" data-limit-preview aria-live="polite">${limitPreview({ ...saved, kg }, d.me.weightGoalKg ?? null, saved)}</p>${submit}<p class="note">An estimate for healthy adults, only visible to you. Update it when your weight changes. Exercise is already included. Please ask a doctor instead if you are pregnant, breastfeeding, ill or have had an eating disorder.</p></form>`;
}
