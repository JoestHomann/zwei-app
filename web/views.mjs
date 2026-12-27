import {
  formatDuration,
  formatKm,
  pace,
  recordingKinds as workoutKinds,
} from "./track.mjs";
import {
  escape as e,
  highFiveText,
  localDay,
  asDay,
  asLocal,
  weeklyMinutes,
  activityTrend,
  own,
  goalPercentage,
  percent,
  connectedWeek,
  localDateTime,
  deviceTimeZone,
  scheduleTimes,
  smoothedWeights,
  inWeek,
  formatNumber,
  dateState,
} from "./domain.mjs";
import { avatar, feed, photoFrame, reportedGoals } from "./feed.mjs";
import { canShareText } from "./share.mjs";
const heading = (title, description) =>
  `<div class="heading"><h1>${e(title)}</h1><p class="subtext">${e(description)}</p></div>`;
const pill = (label, kind = "") =>
  `<span class="tag ${kind}">${e(label)}</span>`;
const card = (title, body, cls = "") =>
  `<section class="card ${cls}" data-section="${e(title)}" tabindex="-1"><h2>${e(title)}</h2>${body}</section>`;
export const sectionLinks = (links) =>
  `<div class="section-links" role="group" aria-label="On this page">${links.map(([id, label]) => `<button type="button" class="secondary" data-action="jump-section" data-id="${e(id)}">${e(label)} <span aria-hidden="true">↓</span></button>`).join("")}</div>`;
export const button = (
  text,
  action,
  cls = "secondary",
  id = "",
  pressed = null,
) =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}"${pressed === null ? "" : ` aria-pressed="${pressed}"`}>${e(text)}</button>`;
// Orange is reserved for the main action of a screen; other forms use "solid".
export const submit = (text, cls = "solid") =>
  `<button type="submit" class="${cls} full">${e(text)}</button>`;
const metric = (value, unit = "min") =>
  `<span class="metric">${e(value)} <small>${e(unit)}</small></span>`;
export const field = (label, name, type = "text", extra = "") =>
  `<label>${e(label)}<input name="${name}" type="${type}" ${extra}></label>`;
export const form = (name, body) =>
  `<form class="form" data-form="${name}">${body}</form>`;
const empty = (text) => `<p class="empty">${e(text)}</p>`;
const list = (items, render, noItems) =>
  items.length
    ? `<ul class="list">${items.map((item) => `<li>${render(item)}</li>`).join("")}</ul>`
    : empty(noItems);
const go = (tab, label) =>
  `<a href="#${tab}" class="btn secondary full">${e(label)}</a>`;
const dateField = (label = "Date", name = "date") =>
  field(label, name, "date", `required value="${localDay()}"`);
const nameOf = (d, id) =>
  id === d.me.id ? "You" : (d.pair?.partner?.name ?? "Partner");
const isShared = (w) => w.shared === true || w.shared === 1;
const moodLabels = {
  good: "I'm feeling good",
  motivation: "I could use some motivation",
  together: "I'd love to do something together",
  support: "I need some support today",
};
const sportStatus = {
  pending: "Proposed",
  proposed: "Proposed",
  accepted: "Confirmed",
  declined: "Declined",
  cancelled: "Cancelled",
  completed: "Completed",
};
const statusKind = (status) =>
  ["pending", "proposed"].includes(status)
    ? "pending"
    : ["accepted", "completed"].includes(status)
      ? "success"
      : "";
const mealStatus = {
  planned: "Planned",
  cooked: "Cooked",
  skipped: "Not today",
  undecided: "Undecided",
};
const dayCount = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  const now = new Date();
  return Math.round(
    (Date.UTC(y, m - 1, d) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
      86400000,
  );
};
const phoneInstallHelp = () =>
  `<p class="subtext">Use the same secure HTTPS address on both phones.</p><ol class="install-steps"><li>Open ZWEI in Safari on your iPhone.</li><li>Tap Share, then Add to Home Screen.</li><li>Enable Open as Web App if offered, then tap Add.</li><li>Open the ZWEI icon and sign in to your own verified account.</li></ol><p class="note">Select Keep me signed in on your personal phone if you want to resume your session. On Android, open Chrome and choose Install app from the browser menu.</p>`;
export function connectionProblem({ offline = false, draftKept = false } = {}) {
  return `<section class="card"><h1>${offline ? "You're offline" : "ZWEI can't be reached"}</h1><p class="subtext">Your private data is hidden until the connection is confirmed. ZWEI reconnects automatically while the app is open.</p>${draftKept ? '<p class="draft-kept"><strong>Your unsaved entry is kept.</strong> It will reappear after reconnecting. Keep the app open until then.</p>' : ""}<p class="note">Changes are never sent again without you.</p><div class="actions">${button("Try again", "refresh", "primary")}${button("Lock view", "lock")}</div></section>`;
}
export function auth(mode, locked = false, registration = null) {
  const back = button("Back to sign-in", "login-mode", "secondary full");
  if (mode === "check-email")
    return (
      heading(
        "Verify your email",
        "Check your inbox for the verification link.",
      ) +
      card(
        "One more step",
        '<p class="subtext">If a new verification is required, you will receive an email. Open the link and confirm with your password. If no link arrives, wait a minute and try signing in again with your email and password.</p><div class="actions">' +
          back +
          "</div>",
      )
    );
  if (mode === "recover-sent")
    return (
      heading(
        "Check your inbox",
        "If the address belongs to a verified account, you will receive a recovery link.",
      ) +
      card(
        "Recover your password",
        '<p class="subtext">The link is valid for 30 minutes. Check your spam folder if needed. You can request a new link if the email does not arrive.</p><div class="actions">' +
          button("Request again", "recover-mode", "secondary full") +
          back +
          "</div>",
      )
    );
  if (mode === "recover")
    return (
      heading(
        "Forgot your password?",
        "Enter the verified email address for your account.",
      ) +
      card(
        "Request link",
        form(
          "recover",
          field(
            "Email",
            "email",
            "email",
            'required autocomplete="email" maxlength="254"',
          ) + submit("Request recovery link", "primary"),
        ) + `<div class="actions">${back}</div>`,
      )
    );
  if (mode === "verify")
    return (
      heading(
        "Verify your email",
        "Confirm the address using the password you chose for this account.",
      ) +
      card(
        "Complete verification",
        form(
          "verify-email",
          field(
            "Your password",
            "password",
            "password",
            'required maxlength="128" autocomplete="current-password"',
          ) + submit("Verify email address", "primary"),
        ) + `<div class="actions">${back}</div>`,
      )
    );
  if (mode === "reset")
    return (
      heading(
        "New password",
        "Choose a new password with at least 12 characters. Your previous sessions will end.",
      ) +
      card(
        "Reset password",
        form(
          "reset-password",
          field(
            "New password",
            "password",
            "password",
            'required minlength="12" maxlength="128" autocomplete="new-password"',
          ) +
            field(
              "Confirm password",
              "passwordConfirmation",
              "password",
              'required minlength="12" maxlength="128" autocomplete="new-password"',
            ) +
            submit("Save new password", "primary"),
        ) + `<div class="actions">${back}</div>`,
      )
    );
  const signup = mode === "signup";
  const closed = signup && registration?.open === false;
  const accessCode =
    registration && !registration.codeRequired
      ? ""
      : field(
          registration ? "Access code" : "Access code (if required)",
          "code",
          "text",
          `${registration ? "required " : ""}autocomplete="off" autocapitalize="none" spellcheck="false"`,
        );
  return `<div class="auth-intro"><section class="card hero"><h1>Two cities.<br>One team.</h1><p class="subtext">Stay active together, support each other, and follow your own path. No comparisons or pressure.</p></section><div class="auth-options">${button("Sign in", "login-mode", signup ? "secondary" : "selected", "", !signup)}${button("Register", "signup-mode", signup ? "selected" : "secondary", "", signup)}</div>${closed ? card("Registration is closed", '<p class="subtext">New accounts cannot be created right now. If you already have an account, sign in instead.</p>') : card(signup ? "Create your account" : "Welcome back", form(signup ? "register" : "login", (signup ? field("Your name", "name", "text", 'required maxlength="80" autocomplete="given-name"') : "") + field("Email", "email", "email", 'required autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" maxlength="254"') + field("Password", "password", "password", `required minlength="${signup ? "12" : "1"}" maxlength="128" autocomplete="${signup ? "new-password" : "current-password"}"`) + (signup ? accessCode : '<label class="check"><input type="checkbox" name="remember"><span>Keep me signed in on this device<br><span class="field-hint">Only use this on your personal device.</span></span></label>') + submit(signup ? "Create account" : "Sign in", "primary")) + (signup ? '<p class="note">Verify your email address before signing in.</p>' : `<div class="actions">${button("Forgot your password?", "recover-mode", "secondary full")}</div>`) + `<p class="note">${locked ? "The previous view was locked. Please sign in again." : "Each person has their own account. Weight records stay private."}</p>`)}<details class="card install-help"><summary>Install ZWEI on your phone</summary>${phoneInstallHelp()}</details></div>`;
}
export function nav(active) {
  const tabs = [
    ["today", "M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z", "Today"],
    ["activity", "M3 12h4l3-7 4 14 3-7h4", "Activity"],
    [
      "nutrition",
      "M5 3v7a3 3 0 0 0 6 0V3M8 3v18M19 3c-3 3-4 6-4 10h4m0-10v18",
      "Nutrition",
    ],
    [
      "together",
      "M12 20 4.5 12.5a5 5 0 0 1 7.5-6.6 5 5 0 0 1 7.5 6.6Z",
      "Together",
    ],
    [
      "profile",
      "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2",
      "Profile",
    ],
  ];
  return tabs
    .map(
      ([tab, icon, name]) =>
        `<a href="#${tab}" class="nav-item" ${active === tab ? 'aria-current="page"' : ""}><svg class="nav-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icon}"/></svg><span>${name}</span></a>`,
    )
    .join("");
}
// A new entry starts with the activity type recorded most recently.
const usualKind = (d) =>
  own(d, d.workouts)
    .sort((a, b) => b.date.localeCompare(a.date))
    .find((w) => workoutKinds.includes(w.kind))?.kind;
const kindOptions = (kinds, selected) =>
  kinds
    .map(
      (kind) =>
        `<option${kind === selected ? " selected" : ""}>${e(kind)}</option>`,
    )
    .join("");
function trackDetails(w) {
  if (!w.seconds) return "";
  const speed = pace(w.kind, w.meters, w.seconds);
  return [
    w.meters ? `${formatKm(w.meters)} km` : "",
    formatDuration(w.seconds),
    speed ? `${speed.value} ${speed.unit}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
function workoutForm(d, workout = null) {
  const usual = usualKind(d);
  const selected = workout ? workout.kind : usual;
  const kinds =
    workout && !workoutKinds.includes(workout.kind)
      ? [...workoutKinds, workout.kind]
      : workoutKinds;
  return form(
    workout ? "workout-edit" : "workout",
    (workout
      ? `<input type="hidden" name="id" value="${e(workout.id)}">`
      : "") +
      `<label>What did you do?<select name="kind" required>${kindOptions(kinds, selected)}</select></label>` +
      field(
        "Duration in minutes",
        "minutes",
        "number",
        `required min="1" max="1440" inputmode="numeric" placeholder="30" value="${e(workout?.minutes ?? "")}"`,
      ) +
      `<div class="quick-values" role="group" aria-label="Quick durations">${[15, 30, 45, 60].map((n) => `<button type="button" class="secondary" data-action="set-minutes" data-id="${n}" aria-label="${n} minutes">${n} min</button>`).join("")}</div>` +
      field(
        "Date",
        "date",
        "date",
        `required value="${e(workout?.date ?? localDay())}"`,
      ) +
      `<label>Active calories (optional)<input name="kcal" type="number" min="1" max="20000" inputmode="numeric" value="${e(workout && !workout.kcalEstimated ? (workout.kcal ?? "") : "")}"><span class="field-hint">For example from your watch. Otherwise ZWEI estimates them from your weight. Only visible to you.</span></label>` +
      (workout
        ? `<p class="note">${isShared(workout) ? "Shared · Changes are also visible to your partner." : "Private · Only you can see this entry."}</p>`
        : d.pair
          ? `<label class="check"><input type="checkbox" name="shared"><span>Share with ${e(d.pair.partner.name)}<br><span class="field-hint">Only this activity contributes to your shared progress.</span></span></label>`
          : '<p class="note">This activity is private.</p>') +
      (workout
        ? `<div class="actions">${submit("Save changes")}${button("Cancel", "cancel-workout-edit")}</div>`
        : submit("Save activity", "primary")),
  );
}
function trend(workouts, options) {
  const values = activityTrend(workouts, options),
    max = Math.max(1, ...values.map((v) => v.value));
  return `<div class="chart-summary"><div><div class="small">This week</div>${metric(values.at(-1).value)}</div><div class="small">Best week: ${Math.max(...values.map((v) => v.value))} min</div></div><div class="chart" role="img" aria-label="${e(values.map((v) => v.label + ": " + v.value + " minutes").join(", "))}">${values.map((v, i) => `<div class="chart-col${i === 7 ? " current" : ""}" style="height:${Math.max(2, Math.round((v.value / max) * 100))}%"></div>`).join("")}</div><div class="chart-labels" aria-hidden="true">${values.map((v, i) => `<span>${i % 2 === 1 ? e(v.label) : ""}</span>`).join("")}</div><details><summary>Show weekly totals</summary>${list(values, (v) => `<div class="row"><span>${e(v.label)}</span><strong>${v.value} min</strong></div>`, "")}</details>`;
}
function progressBar(total, target, label, unit = "min") {
  const fill = percent(total, target);
  return `<div class="progress" role="progressbar" aria-label="${e(label)}" aria-valuenow="${fill}" aria-valuemin="0" aria-valuemax="100" aria-valuetext="${e(`${total} of ${target} ${unit} (${goalPercentage(total, target)} %)`)}"><span style="width:${fill}%"></span></div>`;
}
// One lane per partner. Both use the same scale, so lengths can be compared.
function lanes(d) {
  const people = [d.me, d.pair.partner].map((person) => ({
    name: nameOf(d, person.id),
    minutes: weeklyMinutes(d.activityTotals ?? d.workouts, {
      ownerId: person.id,
      sharedOnly: true,
    }),
  }));
  const scale = Math.max(1, ...people.map((person) => person.minutes));
  return `<div class="lanes">${people.map((person, i) => `<div class="lane ${i ? "lane-partner" : ""}"><div class="row"><span>${e(person.name)}</span>${metric(person.minutes)}</div><div class="lane-track" aria-hidden="true"><span style="width:${percent(person.minutes, scale)}%"></span></div></div>`).join("")}</div>`;
}
function goal(d) {
  const total = weeklyMinutes(d.activityTotals ?? d.workouts, {
      sharedOnly: true,
    }),
    target = Number(d.pair?.goalMinutes) || 0;
  return card(
    "Our weekly goal",
    `<div class="big">${total} <small>${target ? `of ${target} min` : "min"}</small></div>${target ? `${progressBar(total, target, "Shared activity time")}<div class="goal-line"><span>${goalPercentage(total, target)} %</span><span>${total >= target ? "Goal reached" : total ? `${target - total} min to go` : "A short walk is a good start"}</span></div>` : ""}${lanes(d)}<p class="note">${target ? "" : "No goal set. You can add an optional one in Together. "}Only explicitly shared activities count.</p>`,
    "hero",
  );
}
function dateTimeLabels(d, date) {
  const times = scheduleTimes(date, d.pair?.partner?.timeZone);
  return `<span class="date-time-label"><strong>Your device</strong> · ${e(times.local)}</span>${times.partner ? `<span class="date-time-label"><strong>${e(d.pair.partner.name)}</strong> · ${e(times.partner)}</span>` : ""}`;
}
function scheduleField(label, extra = "") {
  return `<label>${e(label)}<input name="date" type="datetime-local" required ${extra}><span class="field-hint">Device time zone: ${e(deviceTimeZone())}.</span></label><p class="schedule-preview note" data-schedule-preview role="status"></p>`;
}
const kgLabel = (kg) => Number(kg).toLocaleString("en-GB") + " kg";
function personalProgress(d, my) {
  const goal = d.me.personalGoalMinutes;
  const partner = d.pair?.partner;
  const weight = d.weights.at(0);
  const weightCard = `<section class="card stat"><p class="eyebrow">Your weight</p><div class="value">${weight ? `${e(Number(weight.kg).toLocaleString("en-GB"))} <small>kg</small>` : "–"}</div><div class="small">Only for you${d.me.weightGoalKg != null ? ` · Goal ${e(kgLabel(d.me.weightGoalKg))}` : ""}</div></section>`;
  const kcalGoal = d.me.exerciseGoalKcal;
  const week = own(d, d.workouts).filter((w) => inWeek(w.date));
  const burned = week.reduce((sum, w) => sum + (w.kcal ?? 0), 0);
  const open = week.filter((w) => w.kcal == null).length;
  const exercise = kcalGoal
    ? `<div class="small">Exercise calories · ${formatNumber(burned)} of ${formatNumber(kcalGoal)} kcal · ${goalPercentage(burned, kcalGoal)} %</div>${progressBar(burned, kcalGoal, "Your exercise calorie goal", "kcal")}${open ? `<p class="note">${open} ${open === 1 ? "activity has" : "activities have"} no calories yet. Add your weight or enter them.</p>` : ""}`
    : "";
  const personal = `<section class="card stat"><p class="eyebrow">Your week</p><div class="value">${my} <small>min</small></div><div class="small">All your activity${goal ? ` · Goal ${e(goal)} min · ${goalPercentage(my, goal)} %` : ""}</div>${goal ? progressBar(my, goal, "Your weekly goal") : ""}${exercise}</section>`;
  if (!partner) return `<div class="grid">${personal}${weightCard}</div>`;
  const shared = weeklyMinutes(d.activityTotals ?? d.workouts, {
    ownerId: partner.id,
    sharedOnly: true,
  });
  const sharedGoal = partner.sharedGoalMinutes;
  const partnerCard = `<section class="card stat"><p class="eyebrow">${e(partner.name)}</p><div class="value">${shared} <small>min</small></div><div class="small">Shared activity${sharedGoal ? ` · Shared goal ${e(sharedGoal)} min · ${goalPercentage(shared, sharedGoal)} %` : ""}</div>${sharedGoal ? progressBar(shared, sharedGoal, "Shared minutes towards the weekly goal") : ""}${reportedGoals(d)}</section>`;
  return `<div class="grid">${personal}${partnerCard}</div>${weightCard}`;
}
const routineLabels = {
  movement: "Move a little",
  food: "Eat mindfully",
  rest: "Take time to rest",
};
function connectedCard(d) {
  const days = connectedWeek(d.pair?.connectedDays ?? []),
    count = days.filter((x) => x.connected).length,
    target = d.pair?.goalDays;
  return card(
    "Connected days this week",
    `<div class="row"><span class="big">${count} <small>of ${target ?? 7}</small></span>${pill(target ? "Your goal" : "No day goal")}</div><div class="week-dots" role="img" aria-label="${e(days.map((day, i) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i] + ": " + (day.connected ? "both connected" : "not yet")).join(", "))}">${days.map((day, i) => `<span><b class="${day.connected ? "connected" : ""}">${day.connected ? "✓" : "·"}</b>${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]}</span>`).join("")}</div><p class="subtext">A day counts when both of you explicitly share an activity. Participation is voluntary.</p>${days.some((x) => x.day === localDay() && x.connected) ? '<p class="tag success">Connected today!</p>' : ""}`,
  );
}
function highFiveCard(d) {
  const incoming = d.encouragements.find(
    (signal) => signal.ownerId === d.pair.partner.id,
  );
  return card(
    "A High Five for you both",
    (incoming
      ? `<p class="subtext">Latest message from ${e(d.pair.partner.name)}</p><p><strong>${e(incoming.text)}</strong><br><span class="small">${e(asLocal(incoming.date))}</span></p>`
      : `<p class="subtext">Let ${e(d.pair.partner.name)} know you're thinking of your shared wins.</p>`) +
      `<div class="actions">${button("Send High Five", "high-five", "solid full")}</div>`,
  );
}
function checkinCard(d) {
  const day = localDay();
  const latest = (ownerId) => d.checkins.find((x) => x.ownerId === ownerId);
  const mine = latest(d.me.id);
  const current = mine?.date === day ? mine : null;
  const partner = d.pair.partner;
  // The partner's civil date can differ, so recent check-ins show their own date.
  const theirs = latest(partner.id);
  const recent = theirs && dayCount(theirs.date) >= -1 ? theirs : null;
  return card(
    "How are you feeling today?",
    (recent
      ? `<p class="partner-mood"><strong>${e(partner.name)}</strong>: ${e(moodLabels[recent.mood] ?? recent.mood)}<br><span class="small">${recent.date === day ? "Today" : e(asDay(recent.date))}</span></p>`
      : "") +
      form(
        "checkin",
        `<label>Visible to ${e(partner.name)}<select name="mood">${Object.entries(
          moodLabels,
        )
          .map(
            ([v, t]) =>
              `<option value="${v}"${v === current?.mood ? " selected" : ""}>${e(t)}</option>`,
          )
          .join("")}</select></label>` +
          submit(current ? "Update check-in" : "Share check-in"),
      ) +
      (current ? '<p class="note">You have checked in today.</p>' : ""),
  );
}
export function today(d) {
  const my = weeklyMinutes(d.activityTotals ?? d.workouts, {
    ownerId: d.me.id,
  });
  const date = d.dates
    .filter(
      (x) =>
        ["pending", "proposed", "accepted"].includes(x.status) &&
        dateState(x) === "upcoming",
    )
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const meal = d.meals
    .filter((x) => x.date >= localDay())
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  return (
    heading(
      `Hello, ${d.me.name}!`,
      d.pair
        ? `You're a team today, even from two different cities.`
        : "Every shared journey starts with your own step.",
    ) +
    (d.pair
      ? goal(d)
      : card(
          "Two cities. One team.",
          '<p class="subtext">Connect with your favourite person and share your small wins.</p><div class="actions">' +
            go("profile", "Connect with your partner") +
            "</div>",
          "hero",
        )) +
    personalProgress(d, my) +
    (date || meal
      ? card(
          "Next moment together",
          (date
            ? `<div class="next-date"><strong>${e(date.title)}</strong><span class="tag ${statusKind(date.status)}">${e(sportStatus[date.status] ?? date.status)}</span><div class="date-times">${dateTimeLabels(d, date.date)}</div>${answerable(d, date) ? `<div class="actions">${answerButtons(date)}</div>` : ""}</div>`
            : "") +
            (meal
              ? `<p><strong>${e(meal.title)}</strong><br><span class="small">${e(asDay(meal.date))} · Cooking date</span></p>`
              : "") +
            go("together", "Plan together"),
        )
      : "") +
    (d.pair?.journey
      ? card(
          "Your journey to the reunion",
          `<div class="row">${metric(d.pair.journey.totalMinutes, `of ${d.pair.journey.targetMinutes} min`)}${pill(goalPercentage(d.pair.journey.totalMinutes, d.pair.journey.targetMinutes) + " %")}</div>${progressBar(d.pair.journey.totalMinutes, d.pair.journey.targetMinutes, "Shared symbolic journey")}<p class="note">Only explicitly shared activity minutes count.</p>`,
        )
      : "") +
    (d.pair
      ? card(
          "Recent shared activity",
          feed(d, 3) +
            `<div class="actions">${go("together", "View shared activity")}</div>`,
        )
      : "")
  );
}
const kg = (value) => (Math.round(value * 10) / 10).toLocaleString("en-GB");
function weightTrend(weights) {
  const values = smoothedWeights(weights).slice(-12);
  if (values.length < 2) return "";
  const readings = values.map((v) => v.kg);
  const lo = Math.min(...readings) - 1,
    hi = Math.max(...readings) + 1;
  const days = values.map((v) => Date.parse(v.date + "T00:00:00Z"));
  const first = days[0],
    span = days.at(-1) - first;
  const x = (i) => (span > 0 ? 8 + ((days[i] - first) * 304) / span : 160);
  const y = (value) => 90 - ((value - lo) / (hi - lo)) * 80;
  const point = (value, i) => `${x(i).toFixed(1)},${y(value).toFixed(1)}`;
  return `<div class="weight-chart"><div class="chart-summary"><div><div class="small">Latest entry</div>${metric(kg(readings.at(-1)), "kg")}</div><div><div class="small">Trend</div>${metric(kg(values.at(-1).trend), "kg")}</div></div><svg viewBox="0 0 320 100" role="img" aria-label="${e(values.map((v) => `${v.date}: ${v.kg} kg`).join(", "))}"><path class="chart-axis" d="M0 98H320"/>${readings.map((value, i) => `<circle class="chart-dot" cx="${x(i).toFixed(1)}" cy="${y(value).toFixed(1)}" r="3"/>`).join("")}<polyline class="chart-line" points="${values.map((v, i) => point(v.trend, i)).join(" ")}"/></svg><div class="chart-dates" aria-hidden="true"><span>${e(asDay(values[0].date))}</span>${span > 0 ? `<span>${e(asDay(values.at(-1).date))}</span>` : ""}</div><p class="note">Dots are your last ${values.length} entries. The line smooths out day-to-day changes, which are normal.</p></div>`;
}
const historyFilters = {
  all: "All entries",
  week: "This week",
  shared: "Shared",
  private: "Private",
};
export function workoutHistory(
  d,
  { filter = "all", editingId = null, openRoutes = new Set() } = {},
) {
  const my = own(d, d.workouts).sort((a, b) => b.date.localeCompare(a.date));
  const visible = my.filter((w) => {
    if (filter === "week") return inWeek(w.date);
    if (filter === "shared") return isShared(w);
    if (filter === "private") return !isShared(w);
    return true;
  });
  return (
    '<p class="note">Up to 500 of your latest entries. Export all your data from Profile.</p>' +
    `<div class="form"><label>Filter history<select data-workout-filter ${editingId ? "disabled" : ""}>${Object.entries(
      historyFilters,
    )
      .map(
        ([key, label]) =>
          `<option value="${key}"${key === filter ? " selected" : ""}>${e(label)}</option>`,
      )
      .join("")}</select></label></div>` +
    `<p class="small history-count" role="status">${visible.length} ${visible.length === 1 ? "Activity" : "Activities"}</p>` +
    list(
      visible,
      (w) =>
        photoFrame(w.photoId, w.kind) +
        `<div class="row"><div><div class="list-title">${e(w.kind)}</div><div class="small">${e(asDay(w.date))} · ${isShared(w) ? "Shared" : "Private"}${w.kcal ? ` · ${w.kcalEstimated ? "about " : ""}${formatNumber(w.kcal)} kcal` : ""}</div>${w.seconds ? `<div class="small">${e(trackDetails(w))}</div>` : ""}</div>${metric(w.minutes)}</div>` +
        (w.hasRoute
          ? `<details class="route" data-route="${e(w.id)}"${openRoutes.has(w.id) ? " open" : ""}><summary>Show map</summary><div class="map" data-route-map></div></details>`
          : "") +
        (w.id === editingId
          ? `<div class="workout-editor">${workoutForm(d, w)}</div>`
          : `<div class="actions workout-actions">${button("Edit", "edit-workout", "secondary icon-btn", w.id)}${d.pair ? button(isShared(w) ? "Make private" : "Share", isShared(w) ? "unshare-workout" : "share-workout", "secondary icon-btn", w.id) : ""}${w.photoId ? button("Remove photo", "remove-workout-photo", "secondary icon-btn", w.id) : `<label class="btn secondary icon-btn file-button">Add photo<input type="file" accept="image/*" data-workout-photo="${e(w.id)}"></label>`}${button("Delete", "delete-workout", "danger icon-btn", w.id)}</div>`),
      my.length
        ? "No activities match this filter."
        : "No activities recorded yet.",
    )
  );
}
export function activity(d, historyOptions = {}) {
  const weights = [...d.weights].sort((a, b) => b.date.localeCompare(a.date));
  return (
    heading("Activity", "Stay active and make progress at your own pace.") +
    sectionLinks([
      ["Record activity", "Record"],
      ["Workout history", "History"],
      ["Weight · only for you", "Weight"],
    ]) +
    card(
      "Record activity",
      `<p class="subtext">Walking, running and cycling also record your route and distance. The map is only visible to you.</p><div class="form"><label>Activity<select data-record-kind>${kindOptions(workoutKinds, usualKind(d))}</select></label>${button("Start", "start-recording", "primary full")}</div><details><summary>Enter an activity manually</summary>${workoutForm(d)}</details>`,
    ) +
    card(
      "Your last eight weeks",
      `<p class="subtext">All your recorded activity minutes.</p>${trend(d.activityTotals ?? d.workouts, { ownerId: d.me.id })}`,
    ) +
    card(
      "Workout history",
      `<div data-workout-history>${workoutHistory(d, historyOptions)}</div>`,
    ) +
    card(
      "Weight · only for you",
      `<p class="subtext">Optional and private. Your partner cannot see these values.</p>` +
        (d.me.weightGoalKg != null
          ? `<p class="note">Your personal goal: ${e(kgLabel(d.me.weightGoalKg))}</p>`
          : "") +
        weightTrend(weights) +
        form(
          "weight",
          field(
            "Weight in kg",
            "kg",
            "number",
            'required min="20" max="500" step="0.1"',
          ) +
            dateField() +
            submit("Save weight"),
        ) +
        list(
          weights,
          (w) =>
            `<div class="row"><div>${metric(Number(w.kg).toLocaleString("en-GB"), "kg")}<div class="small">${e(asDay(w.date))}</div></div>${button("Delete", "delete-weight", "danger icon-btn", w.id)}</div>`,
          "No weight records yet.",
        ),
    )
  );
}
const answerable = (d, x) =>
  ["pending", "proposed"].includes(x.status) &&
  x.creatorId !== d.me.id &&
  dateState(x) !== "past";
const answerButtons = (x) =>
  button("Accept", "date-accept", "solid", x.id) +
  button("Decline", "date-decline", "secondary", x.id);
function sportCards(d) {
  const ordered = [...d.dates].sort((a, b) => a.date.localeCompare(b.date));
  const open = (x) => ["pending", "proposed", "accepted"].includes(x.status);
  const active = ordered.filter((x) => open(x) && dateState(x) !== "past");
  const past = ordered.filter((x) => !active.includes(x)).reverse();
  function sport(x) {
    const mine = x.creatorId === d.me.id,
      complete = (x.completedBy ?? []).includes(d.me.id),
      partnerComplete = (x.completedBy ?? []).includes(d.pair.partner.id),
      ready = (x.readyBy ?? []).includes(d.me.id),
      bothReady = (x.readyBy ?? []).length === 2,
      pending = ["pending", "proposed"].includes(x.status),
      expired = pending && dateState(x) === "past";
    let actions = answerable(d, x) ? answerButtons(x) : "";
    if (
      (pending && mine) ||
      (x.status === "accepted" && !complete && !partnerComplete)
    )
      actions += button("Cancel date", "date-cancel", "danger", x.id);
    if (x.status === "accepted" && !complete) {
      if (new Date(x.date) > new Date())
        actions += button(
          ready ? "Clear readiness" : "I'm ready",
          ready ? "date-unready" : "date-ready",
          "secondary",
          x.id,
        );
      actions += button("Mark as complete", "date-complete", "solid", x.id);
    }
    const canShift =
      ["proposed", "accepted"].includes(x.status) &&
      !complete &&
      !partnerComplete;
    const shift = canShift
      ? `<details><summary>Reschedule</summary>${form("reschedule", `<input type="hidden" name="id" value="${e(x.id)}">` + scheduleField("New date and time", `value="${localDateTime(x.date)}"`) + field("New duration in minutes", "minutes", "number", `required min="1" max="240" value="${x.minutes}"`) + submit("Propose change"))}<p class="note">The other person must confirm the new date.</p></details>`
      : "";
    if (x.status === "accepted" && new Date(x.date) > new Date())
      actions += button("Calendar file", "date-calendar", "secondary", x.id);
    return `<article><div class="row"><h3>${e(x.title)}</h3>${pill(expired ? "Not confirmed" : (sportStatus[x.status] ?? x.status), expired ? "" : statusKind(x.status))}</div><div class="date-times">${dateTimeLabels(d, x.date)}</div><p class="small">${e(x.minutes)} min · By ${e(nameOf(d, x.creatorId))}</p>${complete || partnerComplete ? `<p class="note">${complete ? "You: done" : "You: pending"} · ${e(d.pair.partner.name)}: ${partnerComplete ? "done" : "pending"}</p>` : ""}${bothReady ? '<p class="tag success">You are both ready!</p>' : ""}${x.status === "accepted" && !complete && dateState(x) !== "past" ? `<div class="timer" data-timer-id="${e(x.id)}" data-scheduled="${e(x.date)}" data-minutes="${Number(x.minutes)}"><div class="meter" data-timer-display>${String(x.minutes).padStart(2, "0")}:00</div><div class="actions">${button("Start / Pause", "timer-toggle", "secondary", x.id)}${button("Reset", "timer-reset", "secondary", x.id)}</div><p class="note">Your local timer. It starts manually and does not record activity time.</p></div>` : ""}<div class="actions">${actions}</div>${shift}</article>`;
  }
  return (
    list(active, sport, "No workout dates planned yet.") +
    (past.length
      ? `<details><summary>Past dates (${past.length})</summary>${list(past, sport, "")}</details>`
      : "")
  );
}
function meals(d) {
  const upcoming = d.meals
    .filter((x) => x.date >= localDay())
    .sort((a, b) => a.date.localeCompare(b.date));
  const past = d.meals
    .filter((x) => x.date < localDay())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 30);
  const meal = (x) =>
    `<article><div class="row"><h3>${e(x.title)}</h3>${pill(asDay(x.date))}</div>${x.notes ? `<p class="subtext">${e(x.notes)}</p>` : ""}<p class="small">You: ${e(mealStatus[x.state] ?? x.state ?? "Undecided")} · ${e(d.pair.partner.name)}: ${e(mealStatus[x.partnerState] ?? x.partnerState ?? "Undecided")}</p><div class="actions">${Object.entries(
      mealStatus,
    )
      .filter(([v]) => v !== "undecided")
      .map(([v, t]) =>
        button(
          t,
          "meal-" + v,
          x.state === v ? "selected" : "secondary",
          x.id,
          x.state === v,
        ),
      )
      .join(
        "",
      )}${x.creatorId === d.me.id ? button("Delete plan", "meal-delete", "danger", x.id) : ""}</div></article>`;
  return (
    list(upcoming, meal, "No cooking dates planned yet.") +
    (past.length
      ? `<details><summary>Past cooking dates (${past.length})</summary>${list(past, meal, "")}</details>`
      : "")
  );
}
function journeyCard(d) {
  const j = d.pair?.journey;
  const progress = j ? percent(j.totalMinutes, j.targetMinutes) : 0;
  return card(
    "Bridge the distance",
    `<p class="subtext">A symbolic journey to your reunion. Each explicitly shared activity minute moves your team forward without GPS or distance estimates.</p>${j ? `<div class="journey-road" aria-hidden="true"><span>●</span><div class="journey-line"><div style="width:${progress}%"></div><span class="journey-dot" style="left:${progress}%"></span></div><span>♥</span></div><div class="row">${metric(j.totalMinutes, `of ${j.targetMinutes} min`)}${pill(goalPercentage(j.totalMinutes, j.targetMinutes) + " %")}</div><p class="note">Since ${e(asDay(j.startDay))}${d.pair.reunionDate ? " · Reunion: " + e(asDay(d.pair.reunionDate)) : ""}</p>` : ""}${form("journey", field("Start date", "startDay", "date", `required value="${e(j?.startDay ?? localDay())}"`) + field("Shared minute goal (optional)", "targetMinutes", "number", `min="1" max="100000" value="${e(j?.targetMinutes ?? "")}"`) + submit(j ? "Update journey" : "Start journey"))}<p class="note">Choose a goal that suits you, or leave it blank if you do not want to track a journey.</p>`,
  );
}
export function together(d) {
  if (!d.pair)
    return (
      heading("Together", "Two people. Shared moments.") +
      card(
        "Connect your accounts",
        '<p class="subtext">Start your shared journey with an invitation code. You decide what to share.</p><div class="actions">' +
          go("profile", "Connect with your partner") +
          "</div>",
        "hero",
      )
    );
  return (
    heading(
      "Together",
      `You and ${d.pair.partner.name}: together, even across the distance.`,
    ) +
    sectionLinks([
      ["Shared goals", "Goals"],
      ["Shared activities", "Activity"],
      ["Plan a workout date", "Plans"],
      ["A little encouragement", "Support"],
    ]) +
    goal(d) +
    checkinCard(d) +
    highFiveCard(d) +
    connectedCard(d) +
    journeyCard(d) +
    card(
      "Your activity · 8 weeks",
      `<p class="subtext">Shared activity minutes for your team.</p>${trend(d.activityTotals ?? d.workouts, { sharedOnly: true })}`,
    ) +
    card("Shared activities", feed(d, 30)) +
    card(
      "Shared goals",
      form(
        "goal",
        field(
          "Weekly goal in minutes (optional)",
          "goalMinutes",
          "number",
          `min="1" max="10080" value="${e(d.pair.goalMinutes ?? "")}"`,
        ) +
          field(
            "Connected days per week (optional)",
            "goalDays",
            "number",
            `min="1" max="7" value="${e(d.pair.goalDays ?? "")}"`,
          ) +
          field(
            "Next reunion (optional)",
            "reunionDate",
            "date",
            `value="${e(d.pair.reunionDate ?? "")}"`,
          ) +
          submit("Save goals"),
      ) +
        `<p class="note">Both of you can change the shared goals.${d.pair.goalUpdatedAt ? ` Last saved: ${e(asLocal(d.pair.goalUpdatedAt))}.` : ""} Leave the weekly goal blank if you prefer to stay active without a minute target.</p>`,
    ) +
    card(
      "Plan a workout date",
      `<p class="subtext">Take a walk on the phone, do mobility exercises together, or work out independently at the same time.</p>${sportCards(d)}<h3 class="form-heading">Suggest a date</h3><div class="actions">${button("Phone walk", "sport-template", "secondary", "walk")}${button("Mobility", "sport-template", "secondary", "mobility")}${button("Parallel workout", "sport-template", "secondary", "parallel")}${button("Dancing", "sport-template", "secondary", "dance")}</div>` +
        form(
          "sport-date",
          field(
            "What's your plan?",
            "title",
            "text",
            'required maxlength="100" placeholder="Phone walk"',
          ) +
            scheduleField("Date and time") +
            field(
              "Duration in minutes",
              "minutes",
              "number",
              'required min="1" max="240" value="20"',
            ) +
            submit("Propose date", "primary"),
        ),
    ) +
    card(
      "Plan a cooking date",
      `<p class="subtext">Same recipe, two kitchens. Plan your evening or cook independently.</p>${meals(d)}<h3 class="form-heading">Suggest a dish</h3>` +
        form(
          "meal",
          field(
            "Dish",
            "title",
            "text",
            'required maxlength="100" placeholder="Colourful vegetable bowl"',
          ) +
            dateField() +
            `<label>Recipe or shopping note<textarea name="notes" maxlength="500" placeholder="Ingredients, idea or recipe link"></textarea></label>` +
            submit("Propose cooking date"),
        ),
    ) +
    card(
      "A little encouragement",
      `<p class="subtext">A small message can make a difference.</p>` +
        form(
          "encouragement",
          `<label>Choose a message<select name="text"><option>I'm proud of you!</option><option>You've got this.</option><option>${e(highFiveText)}</option><option>I'm thinking of you.</option></select></label>` +
            submit("Send encouragement"),
        ) +
        list(
          d.encouragements.slice(0, 8),
          (x) =>
            `<div><strong>${e(nameOf(d, x.ownerId))}</strong> · ${e(x.text)}<div class="small">${e(asDay(x.date))}</div></div>`,
          "No encouragements yet.",
        ),
    ) +
    card(
      "Your check-ins",
      list(
        d.checkins.slice(0, 10),
        (x) =>
          `<div><strong>${e(nameOf(d, x.ownerId))}</strong> · ${e(moodLabels[x.mood] ?? x.mood)}<div class="small">${e(asDay(x.date))}</div></div>`,
        "No shared check-ins yet.",
      ),
    )
  );
}
// Shown in Profile so that people can always see whether their app is up to date.
export function versionStatus({ running = null, status = "unknown" } = {}) {
  const message = {
    available: "A new version of ZWEI is ready.",
    current: "You have the latest version.",
    checking: "Checking for updates …",
    failed: "Could not check for updates. Check your internet connection.",
    unknown: "ZWEI checks for updates automatically while it is open.",
  }[status];
  return (
    `<p class="subtext" role="status">${e(message)}</p>` +
    (running ? `<p class="note">Installed version ${e(running)}</p>` : "") +
    `<div class="actions">${status === "available" ? button("Update now", "update-app", "solid") : button("Check for updates", "update-check")}</div>`
  );
}
export function connectPartner(d) {
  return (
    `<p class="subtext">Create a time-limited invitation code or enter the code from your favourite person.</p>` +
    (d.invite
      ? `<p class="code">${e(d.invite.code.replace(/(.{4})(?=.)/g, "$1 "))}</p><p class="small">Valid until ${e(asLocal(d.invite.expiresAt))}. The code works once.</p><div class="actions">${canShareText() ? button("Share code", "share-invite", "primary") : ""}${button("Copy code", "copy-invite")}</div>`
      : "") +
    `<div class="actions">${button(d.invite ? "Create a new code" : "Create invitation code", "invite", d.invite ? "secondary" : "primary")}</div><hr>` +
    form(
      "join",
      field(
        "Invitation code",
        "code",
        "text",
        'required maxlength="100" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"',
      ) + submit("Connect with partner"),
    )
  );
}
export function timeZoneField(value) {
  const zones = [
    ...new Set([
      deviceTimeZone(),
      "UTC",
      ...(Intl.supportedValuesOf?.("timeZone") ?? []),
    ]),
  ].sort();
  return `<label>Time zone (optional)<input name="timeZone" list="time-zones" autocomplete="off" maxlength="80" placeholder="Europe/Berlin" value="${e(value)}"><span class="field-hint">Choose a suggested time zone or enter its IANA name.</span></label><datalist id="time-zones">${zones.map((item) => `<option value="${e(item)}"></option>`).join("")}</datalist><button type="button" class="secondary" data-action="use-device-time-zone">Use device time zone</button>`;
}
const hours = (minutes) =>
  minutes < 60
    ? `${minutes} <small>min</small>`
    : `${Math.floor(minutes / 60)}<small>h</small> ${minutes % 60}<small>m</small>`;
const figure = (label, value) =>
  `<div><dt>${e(label)}</dt><dd class="value">${value}</dd></div>`;
const kilometres = (meters) => `${formatKm(meters)} <small>km</small>`;
function profileHeader(d, mine) {
  const since = new Date();
  since.setDate(since.getDate() - 27);
  const recent = mine.filter((w) => w.date >= localDay(since));
  const sum = (key) => recent.reduce((total, w) => total + (w[key] ?? 0), 0);
  const partner = d.pair?.partner;
  return `<section class="card profile-card"><div class="profile-id">${avatar(d.me.name)}${partner ? avatar(partner.name, "partner") : ""}<div><h1>${e(d.me.name)}</h1><p class="subtext">${partner ? `Team with ${e(partner.name)}` : "Not connected yet"}</p></div></div><p class="eyebrow">Your last 4 weeks</p><dl class="figures">${figure("Activities", recent.length)}${figure("Time", hours(sum("minutes")))}${figure("Distance", sum("meters") ? kilometres(sum("meters")) : "–")}</dl></section>`;
}
function personalBests(d, mine) {
  const top = (key) =>
    mine.reduce(
      (best, w) => ((w[key] ?? 0) > (best?.[key] ?? 0) ? w : best),
      null,
    );
  const longest = top("minutes"),
    farthest = top("meters");
  if (!longest) return "";
  const week = activityTrend(d.activityTotals ?? d.workouts, {
    ownerId: d.me.id,
  }).reduce((best, x) => (x.value > (best?.value ?? 0) ? x : best), null);
  const best = (label, detail, value) =>
    `<li class="row"><div><strong>${e(label)}</strong><div class="small">${e(detail)}</div></div><span class="metric">${value}</span></li>`;
  return card(
    "Your bests",
    `<ul class="list">${best("Longest activity", `${longest.kind} · ${asDay(longest.date)}`, hours(longest.minutes))}${farthest ? best("Longest distance", `${farthest.kind} · ${asDay(farthest.date)}`, kilometres(farthest.meters)) : ""}${week ? best("Most active week", "In the last 8 weeks", hours(week.value)) : ""}</ul>`,
  );
}
export const displaySummary = ({ largeText, highContrast }) =>
  [largeText && "Larger text", highContrast && "Higher contrast"]
    .filter(Boolean)
    .join(", ") || "Standard";
export const versionSummary = ({ status }) =>
  status === "available" ? "Update available" : "";
// One row of a settings group. It shows the current value and opens in place.
const setting = (label, value, body, cls = "") =>
  `<details class="setting ${cls}" name="profile-setting"><summary><span>${e(label)}</span><span class="setting-value">${value}</span></summary><div class="setting-body">${body}</div></details>`;
const settings = (title, rows) =>
  `<section class="setting-group" data-section="${e(title)}" tabindex="-1"><h2>${e(title)}</h2><div class="card">${rows.join("")}</div></section>`;

export function profile(d, display = {}, update = {}) {
  const zone = deviceTimeZone();
  const mine = own(d, d.workouts);
  const partner = d.pair?.partner;
  const sharedRoutines = (d.routines ?? []).filter(
    (entry) => entry.ownerId === d.me.id && entry.checked && entry.shared,
  );
  const share = (checked, label, hint, name = "shared") =>
    `<label class="check"><input type="checkbox" name="${name}"${checked ? " checked" : ""}><span>${label}<br><span class="field-hint">${hint}</span></span></label>`;
  return (
    profileHeader(d, mine) +
    (partner ? "" : card("Connect with your partner", connectPartner(d))) +
    personalBests(d, mine) +
    settings("Goals", [
      setting(
        "Weekly activity",
        d.me.personalGoalMinutes
          ? `${e(d.me.personalGoalMinutes)} min`
          : "No goal",
        form(
          "personal-goal",
          field(
            "Active minutes per week (optional)",
            "minutes",
            "number",
            `min="1" max="10080" inputmode="numeric" value="${e(d.me.personalGoalMinutes ?? "")}"`,
          ) +
            (partner
              ? share(
                  d.me.personalGoalShared,
                  `Share goal with ${e(partner.name)}`,
                  "Only the goal value is shared. Private activities and minutes stay private.",
                ) +
                share(
                  d.me.activityResultShared,
                  `Tell ${e(partner.name)} whether I reach it`,
                  "Appears in your shared feed. All your minutes count, but the private ones are not shown.",
                  "resultShared",
                )
              : '<p class="note">Your weekly goal is private.</p>') +
            submit("Save personal goal"),
        ),
      ),
      setting(
        "Exercise calories",
        d.me.exerciseGoalKcal
          ? `${formatNumber(d.me.exerciseGoalKcal)} kcal`
          : "No goal",
        form(
          "exercise-goal",
          field(
            "Active calories per week (optional)",
            "kcal",
            "number",
            `min="1" max="100000" inputmode="numeric" value="${e(d.me.exerciseGoalKcal ?? "")}"`,
          ) +
            '<p class="note">Calories burned through your activities. ZWEI estimates them from type, duration and your latest weight, unless you enter them yourself.</p>' +
            (partner
              ? share(
                  d.me.exerciseGoalShared,
                  `Tell ${e(partner.name)} whether I reach it`,
                  "Appears in your shared feed. Calories and weight stay private.",
                )
              : "") +
            submit("Save calorie goal"),
        ),
      ),
      setting(
        "Weight",
        d.me.weightGoalKg == null ? "No goal" : e(kgLabel(d.me.weightGoalKg)),
        form(
          "weight-goal",
          field(
            "Weight goal in kg (optional)",
            "kg",
            "number",
            `min="20" max="500" step="0.001" inputmode="decimal" value="${e(d.me.weightGoalKg ?? "")}"`,
          ) +
            '<p class="note">Only visible to you. Leave the field blank to remove the goal.</p>' +
            submit("Save weight goal"),
        ),
      ),
    ]) +
    settings("Account", [
      setting(
        "Name",
        e(d.me.name),
        form(
          "profile",
          field(
            "Display name",
            "name",
            "text",
            `required maxlength="80" autocomplete="given-name" value="${e(d.me.name)}"`,
          ) +
            '<p class="note">Your connected partner can see your name.</p>' +
            submit("Save name"),
        ),
      ),
      `<div class="setting setting-static"><span>Email</span><span class="setting-value">${e(d.me.email)}${d.me.emailVerifiedAt ? " · Verified" : ""}</span></div>`,
      setting(
        "Time zone",
        e(d.me.timeZone ?? "Not set"),
        `<p class="subtext">Your device is set to ${e(zone)}. Workout dates always use the device time when you enter them. A planning time zone helps your partner see when a date takes place for you.</p>` +
          form(
            "time-zone",
            timeZoneField(d.me.timeZone ?? "") +
              (partner
                ? share(
                    d.me.timeZoneShared,
                    `Share this time zone with ${e(partner.name)}`,
                    "Sharing applies to your current pairing and can be turned off here.",
                  )
                : `<p class="note">Your time zone is private until you choose to share it after connecting.</p>`) +
              '<p class="note">To remove your time zone, leave the field blank and turn off sharing.</p>' +
              submit("Save time zone"),
          ),
      ),
      ...(partner
        ? [
            setting(
              "Partner",
              e(partner.name),
              `<p class="subtext">Disconnecting ends sharing. Your own account and private progress are preserved.</p><div class="actions">${button("Disconnect", "disconnect", "danger")}</div>`,
            ),
          ]
        : []),
    ]) +
    settings("App", [
      setting(
        "Display",
        displaySummary(display),
        form(
          "display-preferences",
          `<label class="check"><input type="checkbox" name="largeText"${display.largeText ? " checked" : ""}><span>Larger text</span></label><label class="check"><input type="checkbox" name="highContrast"${display.highContrast ? " checked" : ""}><span>Higher contrast</span></label><p class="note">Applies to this device only.</p>` +
            submit("Save display preferences"),
        ),
      ),
      ...(d.chatgpt
        ? [
            setting(
              "Meal photos with ChatGPT",
              d.chatgpt.connected ? "Connected" : "Not connected",
              d.chatgpt.connected
                ? `<p class="subtext">You're using your ChatGPT plan${d.chatgpt.email ? ` (${e(d.chatgpt.email)})` : ""}. Photos you choose for an estimate are sent to OpenAI and count towards your plan.</p><div class="actions"><a class="btn secondary" href="https://chatgpt.com/settings/usage" target="_blank" rel="noopener noreferrer">Manage usage</a>${button("Disconnect", "chatgpt-disconnect", "danger")}</div>`
                : `<p class="subtext">With ChatGPT Plus or Pro, ZWEI can estimate ingredients and calories from a photo without extra cost. OpenAI allows the sign-in only on a computer.</p><p class="note"><a href="https://github.com/JoestHomann/zwei-app/blob/main/docs/CHATGPT.md" target="_blank" rel="noopener noreferrer">How to connect</a></p>`,
            ),
          ]
        : []),
      setting(
        "Version",
        versionSummary(update),
        `<div data-app-version>${versionStatus(update)}</div>`,
      ),
      setting("Add ZWEI to your Home Screen", "", phoneInstallHelp()),
      setting(
        "Setup guide",
        "",
        `<p class="subtext">Go through goals, weight, time zone and pairing again.</p><div class="actions">${button("Open setup again", "show-setup")}</div>`,
      ),
    ]) +
    settings("Privacy", [
      ...(sharedRoutines.length
        ? [
            setting(
              "Routine sharing",
              `${sharedRoutines.length} shared`,
              `<p class="subtext">Your partner can still see the routines you shared earlier.</p>` +
                list(
                  sharedRoutines,
                  (entry) =>
                    `<div class="row"><div><strong>${e(routineLabels[entry.kind])}</strong><div class="small">${e(entry.date)}</div></div><button type="button" class="secondary" data-action="routine-revoke" data-id="${e(entry.id)}" aria-label="Make ${e(routineLabels[entry.kind])} on ${e(entry.date)} private">Make private</button></div>`,
                  "No recently shared routines.",
                ) +
                `<div class="actions">${button("Make all routines private", "routine-revoke-all")}</div><p class="note">Making routines private removes shared visibility and may update connected days. Your check-ins stay saved.</p>`,
            ),
          ]
        : []),
      setting(
        "Your data",
        "",
        `<p class="subtext">Download the data stored for your account, or load the latest state from the server. Meal photos are not part of the file; touch and hold a photo in the app to save it.</p><div class="actions">${button("Export my data", "export")}${button("Refresh", "refresh")}</div>`,
      ),
      setting(
        "Delete account",
        "",
        `<p class="subtext">Your data will be permanently deleted and any current pairing will end.</p>` +
          form(
            "account-delete",
            field(
              "Confirm password",
              "password",
              "password",
              'required autocomplete="current-password"',
            ) +
              '<button type="submit" class="danger full">Permanently delete account</button>',
          ),
      ),
    ]) +
    button("Sign out", "logout", "secondary full sign-out")
  );
}
