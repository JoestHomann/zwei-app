import { escape as e, own } from "./domain.mjs";
import {
  areas,
  equipment,
  exercises,
  places,
  unitOf,
  weightLabel,
} from "./exercises.mjs";
import { figure, thumbnail } from "./figure.mjs";
import { entryRow, progressBar, row, section } from "./layout.mjs";
import {
  dayChoices,
  dayTitle,
  feels,
  levels,
  minuteChoices,
  nextWorkout,
  planWeeks,
  trainingProgress,
} from "./training.mjs";

// The training plan in Plan, its start in Activity, and what was done in a workout.
const choice = (type, name, value, label, checked) =>
  `<label class="kind"><input type="${type}" name="${e(name)}" value="${e(value)}"${checked ? " checked" : ""}><span>${e(label)}</span></label>`;
const choices = (legend, body, hint = "") =>
  `<fieldset class="kinds"><legend>${e(legend)}</legend>${body}${hint ? `<p class="field-hint">${e(hint)}</p>` : ""}</fieldset>`;
const starting = {
  days: 3,
  minutes: 30,
  level: "new",
  equipment: [],
  avoid: [],
  place: "home",
};
const settingsForm = (plan) => {
  const p = plan ?? starting;
  const radios = (name, options) =>
    options
      .map(([value, label]) =>
        choice("radio", name, value, label, String(p[name]) === String(value)),
      )
      .join("");
  const checks = (name, options) =>
    Object.entries(options)
      .map(([value, label]) =>
        choice(
          "checkbox",
          `${name}-${value}`,
          "on",
          label,
          p[name].includes(value),
        ),
      )
      .join("");
  return `<form class="form training-form" data-form="training-plan">${choices("Where do you train?", radios("place", Object.entries(places)), "You can switch at any time.")}${choices(
    "Workouts per week",
    radios(
      "days",
      dayChoices.map((n) => [n, String(n)]),
    ),
  )}${choices(
    "Time per workout",
    radios(
      "minutes",
      minuteChoices.map((n) => [n, `${n} min`]),
    ),
  )}${choices("Your experience", radios("level", Object.entries(levels)))}${choices(
    "Do you have more than a mat at home?",
    checks("equipment", equipment),
    "Leave this empty if you only have a mat. For your back, a resistance band helps the most.",
  )}${choices(
    "Go easy on",
    checks("avoid", areas),
    "Exercises that put weight on these areas are left out.",
  )}<button class="solid" type="submit">${plan ? "Save plan" : "Create my plan"}</button><p class="note">ZWEI does not replace medical advice. Stop if something hurts.</p></form>`;
};
// Reads the form above. Checkboxes that are off are missing.
export const enteredTraining = (v) => ({
  days: Number(v.days),
  minutes: Number(v.minutes),
  level: v.level,
  equipment: Object.keys(equipment).filter((key) => v["equipment-" + key]),
  avoid: Object.keys(areas).filter((key) => v["avoid-" + key]),
  place: v.place,
});

// "3 × 10 reps" or, with different sets, "11, 10, 10 reps".
export const setsLabel = (id, sets) =>
  `${sets.every((n) => n === sets[0]) ? `${sets.length} × ${sets[0]}` : sets.join(", ")} ${unitOf(exercises[id])}`;
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const plannedWorkout = (d, now = new Date()) =>
  nextWorkout(d.training.plan, d.training.sessions, {
    now,
    activities: own(d, d.workouts),
  });

export const setupText = ({ setup }) =>
  setup ? `<p><strong>Setting up:</strong> ${e(setup)}</p>` : "";
const placeTabs = (plan) =>
  `<div class="tabs training-place" role="group" aria-label="Where you train">${Object.entries(
    places,
  )
    .map(
      ([place, label]) =>
        `<button type="button" data-action="training-place" data-id="${place}" aria-pressed="${plan.place === place}">${label}</button>`,
    )
    .join("")}</div>`;
const excludedRow = ({ excluded = [] }) =>
  excluded.length
    ? row(
        "Exercises you left out",
        String(excluded.length),
        `<ul class="list training-done">${excluded
          .map(
            (id) =>
              `<li>${thumbnail(id)}<div><strong>${e(exercises[id].name)}</strong></div><button type="button" class="secondary" data-action="training-include" data-id="${e(id)}" aria-label="Plan ${e(exercises[id].name)} again">Plan again</button></li>`,
          )
          .join("")}</ul>`,
      )
    : "";

const exerciseRow = ({ exercise, sets, why, kg }) => {
  const x = exercises[exercise];
  return entryRow({
    title: e(x.name),
    meta: e(
      setsLabel(exercise, sets) + (kg ? ` · ${weightLabel(exercise, kg)}` : ""),
    ),
    lead: thumbnail(exercise),
    attributes: `data-entry="exercise:${e(exercise)}"`,
    body: `${figure(exercise)}<p>${e(x.how)}</p>${setupText(x)}<p class="small">Works: ${e(x.muscles)}</p><p class="note">${e(why)}</p><div class="actions"><button type="button" class="secondary" data-action="training-exclude" data-id="${e(exercise)}">Never plan this exercise</button></div>`,
  });
};

export function trainingSection(d, now = new Date()) {
  const { plan, sessions } = d.training ?? {};
  if (!plan)
    return section(
      "Your training",
      `<p class="subtext">Tell ZWEI how often you want to train, at home or in the gym. It plans every workout with sets, reps and weights, shows each exercise and learns from your feedback. At home a mat is enough.</p>${figure("squat")}<div class="card rows">${row("Create my plan", "", settingsForm(null))}</div>`,
      "training",
    );
  const { week, finished, done, goal } = trainingProgress(plan, sessions, now);
  const workout = plannedWorkout(d, now);
  const reached = done >= goal;
  return section(
    "Your training",
    (finished
      ? `<div class="training-review"><p><strong>Six weeks done. Well trained!</strong></p><p>Does your plan still fit? Continue as it is, or change the settings below.</p><div class="actions"><button type="button" class="secondary" data-action="training-continue">Continue for six more weeks</button></div></div>`
      : "") +
      `<p class="subtext">${finished ? "" : `Week ${week} of ${planWeeks} · `}${done} of ${count(goal, "workout")} this week</p>` +
      progressBar(done, goal, "Workouts this week", "workouts") +
      placeTabs(plan) +
      `<div class="training-next"><h3>${e(workout.title)}</h3><p class="small">${reached ? "Your week is complete. This one is optional." : "Your next workout"} · about ${workout.minutes} min</p></div>` +
      (workout.items.length
        ? `<button type="button" class="${reached ? "secondary" : "primary"} full" data-action="training-start">Start workout</button>`
        : "<p>You left out every exercise that fits. Plan some of them again below.</p>") +
      (d.pair && workout.items.length
        ? `<button type="button" class="secondary full training-together" data-action="sport-template" data-id="training">Train at the same time as ${e(d.pair.partner.name)}</button>`
        : "") +
      `<div class="training-exercises">${workout.items.map(exerciseRow).join("")}</div>` +
      `<div class="card rows">${row(
        "Plan settings",
        `${plan.days} × ${plan.minutes} min`,
        settingsForm(plan) +
          '<div class="actions"><button type="button" class="danger" data-action="training-delete">Delete plan</button></div>',
      )}${excludedRow(plan)}</div>`,
    "training",
  );
}

// Activity only starts the workout. What is planned is in Plan.
export function trainingStart(d, now = new Date()) {
  if (!d.training?.plan) return "";
  const { title, items, minutes } = plannedWorkout(d, now);
  if (!items.length) return "";
  return `<section class="training-start" data-section="Next workout" tabindex="-1"><div><h2>${e(title)}</h2><p class="small">Your training plan · ${count(items.length, "exercise")}, about ${minutes} min</p></div><button type="button" class="secondary" data-action="training-start">Start workout</button></section>`;
}

// The exercises of an own activity that was a workout of the plan.
export function trainingDetails(d, workoutId) {
  const session = d.training?.sessions.find((x) => x.workoutId === workoutId);
  if (!session) return "";
  return `<h2 class="person-title">${e(dayTitle(session.day))}</h2><ul class="list training-done">${session.entries
    .map(
      ({ exercise, reps, feel, kg }) =>
        `<li>${thumbnail(exercise)}<div><strong>${e(exercises[exercise].name)}</strong><p class="small">${e(setsLabel(exercise, reps))}${kg ? ` · ${e(weightLabel(exercise, kg))}` : ""} · ${feels[feel]}</p></div></li>`,
    )
    .join("")}</ul><p class="note">Only you can see your exercises.</p>`;
}
