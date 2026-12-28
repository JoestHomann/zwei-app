import { calorieForm } from "./calories-view.mjs";
import { escape as e, asDay, deviceTimeZone, localDay } from "./domain.mjs";
import {
  button,
  connectPartner,
  field,
  form,
  shareTimeZone,
  submit,
  timeZoneField,
} from "./views.mjs";

// First-run setup. Each step saves on its own, so leaving the app loses nothing.
const steps = [
  {
    title: "How active do you want to be?",
    text: "Pick a weekly goal that fits your life. It counts all your activity, from walks to workouts.",
    isSet: (d) => d.me.personalGoalMinutes != null,
    body: (d) =>
      form(
        "setup-goal",
        field(
          "Active minutes per week",
          "minutes",
          "number",
          `class="measure-input" min="1" max="10080" inputmode="numeric" placeholder="0" value="${e(d.me.personalGoalMinutes ?? "")}"`,
        ) +
          `<div class="quick-values" role="group" aria-label="Quick goals">${[60, 120, 180, 240].map((n) => `<button type="button" class="secondary" data-action="set-minutes" data-id="${n}" aria-label="${n} minutes">${n}</button>`).join("")}</div>` +
          `<p class="note">${d.me.personalGoalShared && d.pair ? `Shared with ${e(d.pair.partner.name)}. You can change this in Profile.` : "Private unless you choose to share it in Profile."}</p>` +
          submit("Continue", "primary"),
      ),
  },
  {
    title: "Want to track your weight?",
    place: "Profile and Activity",
    text: "Add where you are and where you want to go. Only you can see these values, never your partner.",
    isSet: (d) => d.weights.length > 0 || d.me.weightGoalKg != null,
    body: (d) => {
      const latest = d.weights[0];
      const current = latest?.date === localDay() ? latest.kg : "";
      const weight = (label, name, value, step, hint = "") =>
        `<label>${label}<input class="measure-input" name="${name}" type="number" min="20" max="500" step="${step}" inputmode="decimal" placeholder="0" value="${e(value)}">${hint ? `<span class="field-hint">${e(hint)}</span>` : ""}</label>`;
      return form(
        "setup-weight",
        `<div class="setup-weights">${weight(
          "Current weight in kg",
          "kg",
          current,
          "0.1",
          latest && current === ""
            ? `Last entry: ${latest.kg} kg on ${asDay(latest.date)}`
            : "",
        )}${weight("Goal weight in kg", "goalKg", d.me.weightGoalKg ?? "", "0.001")}</div>` +
          '<p class="note">Both are optional. You can fill in just one.</p>' +
          submit("Continue", "primary"),
      );
    },
  },
  {
    title: "Want a daily calorie limit?",
    text: "ZWEI works out how much you use in a day and how much you can eat at your pace.",
    place: "Nutrition",
    isSet: (d) => d.nutritionGoal.energy != null,
    body: (d) =>
      calorieForm(d, "setup-calories", submit("Set limit", "primary")),
  },
  {
    title: "Where are you based?",
    text: "Your time zone helps when you plan workouts together from two cities.",
    isSet: (d) => Boolean(d.me.timeZone),
    body: (d) =>
      form(
        "setup-time-zone",
        timeZoneField(d.me.timeZone ?? deviceTimeZone()) +
          `<p class="note">${d.me.timeZoneShared && d.pair ? `Shared with ${e(d.pair.partner.name)}. You can change this in Profile.` : "Private unless you choose to share it in Profile."}</p>` +
          submit("Continue", "primary"),
      ),
  },
  {
    title: "Bring your partner in",
    text: "Connect your two accounts now, or start on your own and do it later.",
    done: {
      title: "You're a team",
      text: "Your accounts are connected. Everything is ready.",
    },
    isSet: (d) => Boolean(d.pair),
    body: (d) =>
      d.pair
        ? `<p class="setup-connected"><strong>You're connected with ${e(d.pair.partner.name)}.</strong><br>You each choose what to share.</p>${d.me.timeZoneShared ? "" : `<p class="subtext">Share your time zone to see planned dates in both of your local times.</p>${shareTimeZone(d)}`}`
        : connectPartner(d),
  },
];
export const setupSteps = steps.length;
// Continues at the first step without a value, for example after iOS closed the app.
export function firstOpenStep(d) {
  const open = steps.findIndex((step) => !step.isSet(d));
  return open < 0 ? steps.length - 1 : open;
}
export function setup(d, index) {
  const step = steps[index];
  const { title, text } = (step.isSet(d) && step.done) || step;
  const last = index === steps.length - 1;
  return `<section class="setup" aria-labelledby="setup-title"><div class="setup-bar"><p class="eyebrow">Step ${index + 1} of ${steps.length}</p>${last ? "" : button("Skip setup", "finish-setup", "setup-quiet")}</div><div class="setup-progress" aria-hidden="true">${steps.map((_, i) => `<span${i <= index ? ' class="reached"' : ""}></span>`).join("")}</div><div class="heading"><h1 id="setup-title" tabindex="-1">${e(title)}</h1><p class="subtext">${e(text)}</p></div>${step.body(d)}${last ? `<div class="actions">${button("Go to Today", "finish-setup", d.pair ? "primary full" : "secondary full")}</div>` : ""}<div class="setup-nav">${index ? button("Back", "setup-back", "setup-quiet") : "<span></span>"}${last ? "" : button("Not now", "setup-next", "setup-quiet")}</div><p class="note">You can change everything later in ${step.place ?? "Profile"}.</p></section>`;
}
