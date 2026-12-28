import {
  formatDuration,
  formatKm,
  pace,
  recordingKinds as workoutKinds,
} from "./track.mjs";
import {
  escape as e,
  localDay,
  asDay,
  asLocal,
  asTime,
  weekStart,
  weeklyMinutes,
  activityTrend,
  own,
  goalPercentage,
  percent,
  connectedWeek,
  daysUntil,
  localDateTime,
  deviceTimeZone,
  scheduleTimes,
  smoothedWeights,
  inWeek,
  formatNumber,
  dateState,
} from "./domain.mjs";
import { avatar, feed, photoFrame, reunionLine, weekReview } from "./feed.mjs";
import { shareSheet, youTwo } from "./moments.mjs";
import { entryRow, row, rowGroup, section } from "./layout.mjs";
import { canShareText } from "./share.mjs";
const heading = (title, description) =>
  `<div class="heading"><h1>${e(title)}</h1><p class="subtext">${e(description)}</p></div>`;
const pill = (label, kind = "") =>
  `<span class="tag ${kind}">${e(label)}</span>`;
const card = (title, body, cls = "") =>
  `<section class="card ${cls}" data-section="${e(title)}" tabindex="-1"><h2>${e(title)}</h2>${body}</section>`;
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
const phoneInstallHelp = () =>
  `<p class="subtext">Use the same secure HTTPS address on both phones.</p><ol class="install-steps"><li>Open ZWEI in Safari on your iPhone.</li><li>Tap Share, then Add to Home Screen.</li><li>Enable Open as Web App if offered, then tap Add.</li><li>Open the ZWEI icon and sign in to your own verified account.</li></ol><p class="note">Select Keep me signed in on your personal phone if you want to resume your session. On Android, open Chrome and choose Install app from the browser menu.</p>`;
export function connectionProblem({
  offline = false,
  draftKept = false,
  canRecord = false,
} = {}) {
  return `<section class="card"><h1>${offline ? "You're offline" : "ZWEI can't be reached"}</h1><p class="subtext">Your private data is hidden until the connection is confirmed. ZWEI reconnects automatically while the app is open.</p>${draftKept ? '<p class="draft-kept"><strong>Your unsaved entry is kept.</strong> It will reappear after reconnecting. Keep the app open until then.</p>' : ""}<p class="note">Changes are never sent again without you.</p><div class="actions">${button("Try again", "refresh", canRecord ? "solid" : "primary")}${button("Lock view", "lock")}</div></section>${canRecord ? `<section class="section record" data-section="Record activity"><h2>Record without a connection</h2><p class="subtext">Your recording stays on this device until ZWEI can save it.</p>${kindPicker(workoutKinds[0])}${button("Start", "start-recording", "primary full start")}</section>` : ""}`;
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
  return `<div class="auth-intro"><section class="card hero"><h1>Two cities.<br>One team.</h1><p class="subtext">Stay active together, support each other, and follow your own path. No comparisons or pressure.</p></section><div class="auth-options">${button("Sign in", "login-mode", signup ? "secondary" : "selected", "", !signup)}${button("Register", "signup-mode", signup ? "selected" : "secondary", "", signup)}</div>${closed ? card("Registration is closed", '<p class="subtext">New accounts cannot be created right now. If you already have an account, sign in instead.</p>') : card(signup ? "Create your account" : "Welcome back", form(signup ? "register" : "login", (signup ? field("Your name", "name", "text", 'required maxlength="80" autocomplete="given-name"') : "") + field("Email", "email", "email", 'required autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" maxlength="254"') + `<label>Password<input name="password" type="password" required minlength="${signup ? "12" : "1"}" maxlength="128" autocomplete="${signup ? "new-password" : "current-password"}">${signup ? '<span class="field-hint">At least 12 characters.</span>' : ""}</label>` + (signup ? accessCode : '<label class="check"><input type="checkbox" name="remember" checked><span>Keep me signed in on this device<br><span class="field-hint">Turn this off on a shared device.</span></span></label>') + submit(signup ? "Create account" : "Sign in", "primary")) + (signup ? '<p class="note">Verify your email address before signing in.</p>' : `<div class="actions">${button("Forgot your password?", "recover-mode", "secondary full")}</div>`) + `<p class="note">${locked ? "The previous view was locked. Please sign in again." : "Each person has their own account. Weight records stay private."}</p>`)}<details class="card install-help"><summary>Install ZWEI on your phone</summary>${phoneInstallHelp()}</details></div>`;
}
// "waiting" counts the partner's proposals that still need an answer.
export function nav(active, waiting = 0) {
  const tabs = [
    ["today", "M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z", "Today"],
    ["activity", "M3 12h4l3-7 4 14 3-7h4", "Activity"],
    [
      "nutrition",
      "M5 3v7a3 3 0 0 0 6 0V3M8 3v18M19 3c-3 3-4 6-4 10h4m0-10v18",
      "Nutrition",
    ],
    [
      "plan",
      "M8 3v4M16 3v4M4 9.5h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z",
      "Plan",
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
        `<a href="#${tab}" class="nav-item" ${active === tab ? 'aria-current="page"' : ""}><svg class="nav-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icon}"/></svg><span>${name}</span>${tab === "plan" && waiting ? `<span class="nav-badge"><span aria-hidden="true">${waiting}</span><span class="sr-only">${waiting === 1 ? "1 proposal" : `${waiting} proposals`} to answer</span></span>` : ""}</a>`,
    )
    .join("");
}
// A new entry starts with the activity type recorded most recently.
const usualKind = (d) =>
  own(d, d.workouts)
    .sort((a, b) => b.date.localeCompare(a.date))
    .find((w) => workoutKinds.includes(w.kind))?.kind;
const plannedKinds = [
  [/walk/i, "Walking"],
  [/run|jog/i, "Running"],
  [/cycl|bike|ride/i, "Cycling"],
  [/strength|gym|weights/i, "Strength training"],
  [/yoga|mobility|stretch/i, "Yoga / Mobility"],
  [/swim/i, "Swimming"],
];
// The most likely activity of a planned date. It can be changed before saving.
export const dateKind = (d, date) =>
  plannedKinds.find(([words]) => words.test(date.title))?.[1] ??
  usualKind(d) ??
  "Other";
const kindPicker = (selected) =>
  `<fieldset class="kinds"><legend class="sr-only">Activity</legend>${workoutKinds.map((kind) => `<label class="kind"><input type="radio" name="record-kind" value="${e(kind)}" data-record-kind${kind === selected ? " checked" : ""}><span>${e(kind)}</span></label>`).join("")}</fieldset>`;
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
      // A recorded route already contains the distance.
      (workout?.hasRoute
        ? ""
        : `<label>Distance in km (optional)<input name="km" type="number" min="0.01" max="1000" step="0.01" inputmode="decimal" value="${e(workout?.meters ? workout.meters / 1000 : "")}"></label>`) +
      `<label>Note (optional)<textarea name="note" maxlength="280" placeholder="Rainy, but worth it">${e(workout?.note ?? "")}</textarea></label>` +
      `<label>Active calories (optional)<input name="kcal" type="number" min="1" max="20000" inputmode="numeric" value="${e(workout && !workout.kcalEstimated ? (workout.kcal ?? "") : "")}"><span class="field-hint">For example from your watch. Otherwise ZWEI estimates them from your weight. Only visible to you.</span></label>` +
      (workout
        ? `<p class="note">${isShared(workout) ? "Shared · Changes are also visible to your partner." : "Private · Only you can see this entry."}</p>`
        : d.pair
          ? `<label class="check"><input type="checkbox" name="shared"><span>Share with ${e(d.pair.partner.name)}<br><span class="field-hint">Shares type, time, distance, note and photo. Never calories.</span></span></label>`
          : '<p class="note">This activity is private.</p>') +
      (workout
        ? `<div class="actions">${submit("Save changes")}${button("Cancel", "cancel-post-edit")}</div>`
        : submit("Save activity", "primary")),
  );
}
function trend(workouts, options) {
  const values = activityTrend(workouts, options),
    max = Math.max(1, ...values.map((v) => v.value));
  return `<div class="chart-summary"><strong>Last eight weeks</strong><div class="small">Best week: ${Math.max(...values.map((v) => v.value))} min</div></div><div class="chart" role="img" aria-label="${e(values.map((v) => v.label + ": " + v.value + " minutes").join(", "))}">${values.map((v, i) => `<div class="chart-col${i === 7 ? " current" : ""}" style="height:${Math.max(2, Math.round((v.value / max) * 100))}%"></div>`).join("")}</div><div class="chart-labels" aria-hidden="true">${values.map((v, i) => `<span>${i % 2 === 1 ? e(v.label) : ""}</span>`).join("")}</div><details><summary>Show weekly totals</summary>${list(values, (v) => `<div class="row"><span>${e(v.label)}</span><strong>${v.value} min</strong></div>`, "")}</details>`;
}
function progressBar(total, target, label, unit = "min") {
  const fill = percent(total, target);
  return `<div class="progress" role="progressbar" aria-label="${e(label)}" aria-valuenow="${fill}" aria-valuemin="0" aria-valuemax="100" aria-valuetext="${e(`${total} of ${target} ${unit} (${goalPercentage(total, target)} %)`)}"><span style="width:${fill}%"></span></div>`;
}
// Two lanes, one per partner. Each one runs towards the person's own goal, so a runner
// and a beginner contribute equally. The partner's minutes stay private.
function teamGoal(d) {
  const { partner } = d.pair;
  const week = localDay(weekStart());
  const reached = (id) =>
    (d.goalResults ?? []).some((x) => x.ownerId === id && x.week === week);
  const totals = d.activityTotals ?? d.workouts;
  const goal = d.me.personalGoalMinutes;
  const mine = weeklyMinutes(totals, { ownerId: d.me.id });
  const shared = weeklyMinutes(totals, {
    ownerId: partner.id,
    sharedOnly: true,
  });
  const done = { me: reached(d.me.id), partner: reached(partner.id) };
  const lane = (name, value, fill, cls = "") =>
    `<div class="lane ${cls}"><div class="row"><span>${e(name)}</span>${value}</div><div class="lane-track" aria-hidden="true"><span style="width:${fill}%"></span></div></div>`;
  const status = (isDone, open) =>
    isDone ? pill("✓ Reached", "success") : pill(open);
  return (
    `<h3 class="team-heading">Team goal</h3><p class="subtext">${done.me && done.partner ? "You did it. Both of you reached your own goal this week." : "Your team wins the week when both of you reach your own goal."}</p>` +
    `<div class="lanes">${lane(
      "You",
      goal
        ? done.me
          ? status(true)
          : metric(mine, `of ${goal} min`)
        : pill("No goal yet"),
      done.me ? 100 : percent(mine, goal),
    )}${lane(
      partner.name,
      status(done.partner, partner.reportsGoal ? "On the way" : "Not shared"),
      done.partner ? 100 : percent(shared, partner.sharedGoalMinutes ?? 0),
      "lane-partner",
    )}</div>` +
    (goal && !d.me.activityResultShared
      ? `<p class="note">${e(partner.name)} cannot see yet whether you reach your goal. You can change this below.</p>`
      : "")
  );
}
function personalGoalForm(d) {
  const partner = d.pair?.partner;
  return form(
    "personal-goal",
    field(
      "Active minutes per week (optional)",
      "minutes",
      "number",
      `min="1" max="10080" inputmode="numeric" value="${e(d.me.personalGoalMinutes ?? "")}"`,
    ) +
      (partner
        ? shareChoice(
            d.me.activityResultShared,
            `Tell ${e(partner.name)} whether I reach it`,
            "Counts towards your team goal and appears in Today. All your minutes count, but the private ones are not shown.",
            "resultShared",
          ) +
          shareChoice(
            d.me.personalGoalShared,
            `Share goal with ${e(partner.name)}`,
            "Only the goal value is shared. Private activities and minutes stay private.",
          )
        : '<p class="note">Your weekly goal is private.</p>') +
      submit("Save personal goal"),
  );
}
function dateTimeLabels(d, date) {
  const times = scheduleTimes(date, d.pair?.partner?.timeZone);
  return `<span class="date-time-label"><strong>Your device</strong> · ${e(times.local)}</span>${times.partner ? `<span class="date-time-label"><strong>${e(d.pair.partner.name)}</strong> · ${e(times.partner)}</span>` : ""}`;
}
function scheduleField(label, extra = "") {
  return `<label>${e(label)}<input name="date" type="datetime-local" required ${extra}><span class="field-hint">Device time zone: ${e(deviceTimeZone())}.</span></label><p class="schedule-preview note" data-schedule-preview role="status"></p>`;
}
const shareChoice = (checked, label, hint, name = "shared") =>
  `<label class="check"><input type="checkbox" name="${name}"${checked ? " checked" : ""}><span>${label}<br><span class="field-hint">${hint}</span></span></label>`;
const kgLabel = (kg) => Number(kg).toLocaleString("en-GB") + " kg";
// The person's own week, including private activities.
function weekSection(d) {
  const totals = d.activityTotals ?? d.workouts;
  const my = weeklyMinutes(totals, { ownerId: d.me.id });
  const goal = d.me.personalGoalMinutes;
  const burned = own(d, d.workouts)
    .filter((w) => inWeek(w.date))
    .reduce((sum, w) => sum + (w.kcal ?? 0), 0);
  return section(
    "Your week",
    `<div class="big">${my} <small>${goal ? `of ${e(goal)} min` : "min"}</small></div>${goal ? `${progressBar(my, goal, "Your weekly goal")}<div class="goal-line"><span>${goalPercentage(my, goal)} %</span></div>` : ""}${burned ? `<p class="small">About ${formatNumber(burned)} active kcal, only visible to you</p>` : ""}<div class="week-history">${trend(totals, { ownerId: d.me.id })}</div>`,
    "week",
  );
}
const routineLabels = {
  movement: "Move a little",
  food: "Eat mindfully",
  rest: "Take time to rest",
};
function connectedDays(d) {
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const days = connectedWeek(d.pair.connectedDays ?? []),
    count = days.filter((x) => x.connected).length,
    target = d.pair.goalDays;
  return `<div class="big">${count} <small>${target ? `of ${e(target)} ` : ""}connected ${(target ?? count) === 1 ? "day" : "days"}</small></div><div class="week-dots" role="img" aria-label="${e(days.map((day, i) => `${names[i]}: ${day.connected ? "both active" : "not yet"}`).join(", "))}">${days.map((day, i) => `<span><b class="${day.connected ? "is-connected" : ""}">${day.connected ? "✓" : "·"}</b>${names[i]}</span>`).join("")}</div><p class="note">A day is connected when both of you share an activity. How long it was does not matter.</p>`;
}
// Today shows what happened and lets partners answer each other. Recording belongs to
// Activity, and goals and dates to Plan.
export function today(
  d,
  { now = new Date(), pushHint = false, share, editingId = null } = {},
) {
  const date = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return (
    `<div class="heading"><p class="eyebrow">${e(date)}</p><h1>Today</h1>${reunionLine(d, now)}</div>` +
    (d.pair ? youTwo(d, now) : "") +
    (d.pair && pushHint
      ? `<section class="hint" data-section="Notifications"><p>Get a notification when ${e(d.pair.partner.name)} shares something or suggests a date?</p><div class="actions">${button("Turn on", "push-on", "solid")}${button("Not now", "push-hint-hide")}</div></section>`
      : "") +
    (d.pair ? weekReview(d, now) : "") +
    feed(d, now, { editingId, workoutForm }) +
    (d.pair
      ? ""
      : `<section class="section" data-section="Connect"><h2>Two cities. One team.</h2><p class="subtext">Share your day with your favourite person once your accounts are connected.</p><div class="actions">${go("profile", "Connect with your partner")}</div></section>`) +
    (d.pair ? shareSheet(d, share, now) : "")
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
    `<div class="log-filter"><label><span class="sr-only">Filter history</span><select data-workout-filter ${editingId ? "disabled" : ""}>${Object.entries(
      historyFilters,
    )
      .map(
        ([key, label]) =>
          `<option value="${key}"${key === filter ? " selected" : ""}>${e(label)}</option>`,
      )
      .join(
        "",
      )}</select></label><p class="small history-count" role="status">${visible.length} ${visible.length === 1 ? "activity" : "activities"}</p></div>` +
    (visible.length
      ? `<div class="entries">${visible
          .map((w) =>
            entryRow({
              title: e(w.kind),
              meta: `${e(asDay(w.date))} · ${isShared(w) ? "Shared" : "Private"}`,
              value: metric(w.minutes),
              attributes: `data-entry="${e(w.id)}"${w.id === editingId ? " open" : ""}`,
              body: workoutDetails(d, w, { editingId, openRoutes }),
            }),
          )
          .join("")}</div>`
      : empty(
          my.length
            ? "No activities match this filter."
            : "No activities recorded yet.",
        )) +
    '<p class="note">Up to 500 of your latest entries. Export all your data from Profile.</p>'
  );
}
function workoutDetails(d, w, { editingId, openRoutes }) {
  const facts = [
    w.imported && !w.hasRoute ? "From Apple Health" : "",
    trackDetails(w),
    w.kcal
      ? `${w.kcalEstimated ? "about " : ""}${formatNumber(w.kcal)} kcal`
      : "",
  ].filter(Boolean);
  return (
    photoFrame(w.photoId, w.kind) +
    (facts.length ? `<p class="small">${e(facts.join(" · "))}</p>` : "") +
    (w.note ? `<p class="post-text">${e(w.note)}</p>` : "") +
    (w.hasRoute
      ? `<details class="route" data-route="${e(w.id)}"${openRoutes.has(w.id) ? " open" : ""}><summary>Show map</summary><div class="map" data-route-map></div></details>`
      : "") +
    (w.id === editingId
      ? `<div class="workout-editor">${workoutForm(d, w)}</div>`
      : `<div class="actions workout-actions">${button("Edit", "edit-workout", "secondary icon-btn", w.id)}${d.pair ? button(isShared(w) ? "Make private" : "Share", isShared(w) ? "unshare-workout" : "share-workout", "secondary icon-btn", w.id) : ""}${w.photoId ? button("Remove photo", "remove-workout-photo", "secondary icon-btn", w.id) : `<label class="btn secondary icon-btn file-button">Add photo<input type="file" accept="image/*" data-workout-photo="${e(w.id)}"></label>`}${button("Delete", "delete-workout", "danger icon-btn", w.id)}</div>`)
  );
}
// No "accept" on the input: iPhones would grey out GPX files, which they do not know.
const stravaImport = () =>
  `<ol class="install-steps"><li>Open your activity on strava.com in the browser. The Strava app cannot export it.</li><li>Open the menu with the three dots and choose Export GPX.</li><li>Choose the downloaded file here. You can check everything before it is saved.</li></ol><label class="btn solid full file-button">Choose GPX file<input type="file" data-gpx-file></label><p class="note">GPX files from other apps work too. Runs can also arrive on their own through Apple Health: <a href="https://github.com/JoestHomann/zwei-app/blob/main/docs/STRAVA.md" target="_blank" rel="noopener noreferrer">How to set it up</a></p>`;
// Activity only records: start one, add one by hand, and keep the own log.
export function activity(d, historyOptions = {}) {
  const weights = [...d.weights].sort((a, b) => b.date.localeCompare(a.date));
  const usual = usualKind(d) ?? workoutKinds[0];
  return (
    `<div class="heading"><h1>Activity</h1></div>` +
    `<section class="record" data-section="Record activity" tabindex="-1">${kindPicker(usual)}${button("Start", "start-recording", "primary full start")}<p class="note">Walking, running and cycling also record your route. The map is only visible to you.</p></section>` +
    `<div class="card rows">${row("Add a past activity", "", workoutForm(d))}${row("Import from Strava", "", stravaImport())}${row(
      "Weight · only for you",
      weights.length ? e(kgLabel(weights[0].kg)) : "Not recorded",
      form(
        "weight",
        field(
          "Weight in kg",
          "kg",
          "number",
          'required min="20" max="500" step="0.1" inputmode="decimal"',
        ) +
          dateField() +
          submit("Save weight"),
      ) +
        (d.me.weightGoalKg != null
          ? `<p class="note">Your personal goal: ${e(kgLabel(d.me.weightGoalKg))}</p>`
          : "") +
        weightTrend(weights) +
        list(
          weights,
          (w) =>
            `<div class="row"><div>${metric(Number(w.kg).toLocaleString("en-GB"), "kg")}<div class="small">${e(asDay(w.date))}</div></div>${button("Delete", "delete-weight", "danger icon-btn", w.id)}</div>`,
          "No weight records yet.",
        ) +
        '<p class="note">Your partner cannot see these values.</p>',
    )}</div>` +
    weekSection(d) +
    section(
      "Your log",
      `<div data-workout-history>${workoutHistory(d, historyOptions)}</div>`,
    )
  );
}
const answerable = (d, x) =>
  ["pending", "proposed"].includes(x.status) &&
  x.creatorId !== d.me.id &&
  dateState(x) !== "past";
const undecided = (d, x) =>
  x.creatorId !== d.me.id &&
  (x.state ?? "undecided") === "undecided" &&
  x.date >= localDay();
// Weeks of one series count as a single proposal.
export const waitingProposals = (d) =>
  d.pair
    ? new Set(
        d.dates.filter((x) => answerable(d, x)).map((x) => x.seriesId ?? x.id),
      ).size + d.meals.filter((x) => undecided(d, x)).length
    : 0;
const answerButtons = (x, weeks) =>
  button(
    weeks > 1 ? `Accept all ${weeks} weeks` : "Accept",
    "date-accept",
    "solid",
    x.id,
  ) + button("Decline", "date-decline", "secondary", x.id);
// Turns addresses in a note into links. Everything else stays plain text.
const linked = (text) =>
  String(text)
    .split(/(https?:\/\/[^\s<>"]+)/)
    .map((part, i) =>
      i % 2
        ? `<a href="${e(part)}" target="_blank" rel="noopener noreferrer">${e(part.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60))}</a>`
        : e(part),
    )
    .join("");
const dateBlock = (iso) => {
  const date = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  const part = (options) => e(date.toLocaleDateString("en-GB", options));
  return `<span class="date-block" aria-hidden="true"><b>${part({ day: "numeric" })}</b>${part({ month: "short" })}</span>`;
};
// Workout and cooking dates in one chronological list.
function agenda(d) {
  const ordered = [...d.dates].sort((a, b) => a.date.localeCompare(b.date));
  const open = (x) => ["pending", "proposed", "accepted"].includes(x.status);
  const active = ordered.filter((x) => open(x) && dateState(x) !== "past");
  // Only the next open week of a series is listed. The later ones wait behind it.
  const firsts = [];
  for (const x of active) {
    const known =
      x.seriesId &&
      firsts.find(
        ({ first }) =>
          first.seriesId === x.seriesId &&
          first.status === x.status &&
          first.creatorId === x.creatorId,
      );
    if (known) known.later.push(x);
    else firsts.push({ first: x, later: [] });
  }
  const pastDates = ordered.filter((x) => !active.includes(x)).reverse();
  const byDate = [...d.meals].sort((a, b) => a.date.localeCompare(b.date));
  const pastMeals = byDate
    .filter((x) => x.date < localDay())
    .reverse()
    .slice(0, 30);
  function sport(x, later = [], nested = false) {
    const mine = x.creatorId === d.me.id,
      complete = (x.completedBy ?? []).includes(d.me.id),
      partnerComplete = (x.completedBy ?? []).includes(d.pair.partner.id),
      pending = ["pending", "proposed"].includes(x.status),
      expired = pending && dateState(x) === "past";
    let actions = "";
    if (
      (pending && mine) ||
      (x.status === "accepted" && !complete && !partnerComplete)
    )
      actions +=
        button("Cancel date", "date-cancel", "danger", x.id) +
        (later.length
          ? button("Cancel all weeks", "date-cancel-series", "danger", x.id)
          : "");
    // Logging the activity completes the date, so nothing is entered twice.
    const started =
      x.status === "accepted" &&
      !complete &&
      Date.parse(x.date) - 15 * 60000 <= Date.now();
    const log = started
      ? `<div class="actions">${button("Start recording", "date-start", "primary", x.id)}</div><details><summary>Log it without recording</summary>${form("date-workout", `<input type="hidden" name="id" value="${e(x.id)}"><label>What did you do?<select name="kind" required>${kindOptions(workoutKinds, dateKind(d, x))}</select></label>${field("Duration in minutes", "minutes", "number", `required min="1" max="1440" inputmode="numeric" value="${x.minutes}"`)}<button type="submit" class="solid full" value="share">Share with ${e(d.pair.partner.name)}</button><button type="submit" class="secondary full" value="private">Save only for me</button>`)}</details>`
      : "";
    const canShift =
      ["proposed", "accepted"].includes(x.status) &&
      !complete &&
      !partnerComplete;
    const shift = canShift
      ? `<details><summary>Reschedule</summary>${form("reschedule", `<input type="hidden" name="id" value="${e(x.id)}">` + scheduleField("New date and time", `value="${localDateTime(x.date)}"`) + field("New duration in minutes", "minutes", "number", `required min="1" max="240" value="${x.minutes}"`) + submit("Propose change"))}<p class="note">The other person must confirm the new date.</p></details>`
      : "";
    if (x.status === "accepted" && new Date(x.date) > new Date())
      actions += button("Calendar file", "date-calendar", "secondary", x.id);
    const status = expired
      ? "Not confirmed"
      : (sportStatus[x.status] ?? x.status);
    return (
      entryRow({
        attributes: `data-entry="${e(x.id)}"`,
        lead: dateBlock(x.date),
        title: e(x.title),
        meta: `${e(asTime(x.date))} · ${e(x.minutes)} min`,
        value: pill(status, expired ? "" : statusKind(x.status)),
        body: `<div class="date-times">${dateTimeLabels(d, x.date)}</div><p class="small">Suggested by ${mine ? "you" : e(d.pair.partner.name)}${later.length ? ` · Weekly, ${later.length} more until ${e(asDay(localDay(new Date(later.at(-1).date))))}` : ""}</p>${complete || partnerComplete ? `<p class="note">${complete ? "You: done" : "You: pending"} · ${e(d.pair.partner.name)}: ${partnerComplete ? "done" : "pending"}</p>` : ""}${log}<div class="actions">${actions}</div>${shift}${later.length ? `<details><summary>Later weeks (${later.length})</summary><div class="entries">${later.map((next) => sport(next, [], true)).join("")}</div></details>` : ""}`,
      }) +
      (answerable(d, x) && !nested
        ? `<div class="actions entry-answer">${answerButtons(x, 1 + later.length)}</div>`
        : "")
    );
  }
  const meal = (x) =>
    entryRow({
      attributes: `data-entry="${e(x.id)}"`,
      lead: dateBlock(x.date),
      title: e(x.title),
      meta: `Cooking date${x.startsAt ? ` · ${e(asTime(x.startsAt))}` : ""}`,
      value: pill(mealStatus[x.state] ?? "Undecided"),
      body: `${x.startsAt ? `<div class="date-times">${dateTimeLabels(d, x.startsAt)}</div>` : ""}${x.notes ? `<p class="subtext meal-notes">${linked(x.notes)}</p>` : ""}<p class="small">You: ${e(mealStatus[x.state] ?? x.state ?? "Undecided")} · ${e(d.pair.partner.name)}: ${e(mealStatus[x.partnerState] ?? x.partnerState ?? "Undecided")}</p><div class="actions">${Object.entries(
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
        )}${x.creatorId === d.me.id ? button("Delete plan", "meal-delete", "danger", x.id) : ""}</div>`,
    }) +
    (undecided(d, x)
      ? `<div class="actions entry-answer">${button("I'm in", "meal-planned", "solid", x.id)}${button("Not today", "meal-skipped", "secondary", x.id)}</div>`
      : "");
  const upcoming = [
    ...firsts.map(({ first, later }) => [
      Date.parse(first.date),
      sport(first, later),
    ]),
    // Without a time, a cooking date follows the workouts of its day.
    ...byDate
      .filter((x) => x.date >= localDay())
      .map((x) => [Date.parse(x.startsAt ?? `${x.date}T23:59:59`), meal(x)]),
  ]
    .sort((a, b) => a[0] - b[0])
    .map(([, html]) => html);
  const past = (label, items, render) =>
    items.length
      ? `<details class="past"><summary>${label} (${items.length})</summary><div class="entries">${items.map(render).join("")}</div></details>`
      : "";
  return section(
    "Coming up",
    (upcoming.length
      ? `<div class="entries">${upcoming.join("")}</div>`
      : `<p class="subtext">Nothing planned yet. Suggest a workout or a meal you both cook.</p>`) +
      past("Past workout dates", pastDates, sport) +
      past("Past cooking dates", pastMeals, meal),
  );
}
// The countdown opens the page once a date is set.
function reunion(d) {
  const date = d.pair.reunionDate;
  const days = date ? daysUntil(date) : -1;
  if (days < 0) return "";
  return `<section class="countdown"><div class="big">${days || "Today"}${days ? ` <small>${days === 1 ? "day" : "days"}</small>` : ""}</div><p class="subtext">${days ? `Until you see each other · ${e(asDay(date))}` : "Your reunion. Enjoy your time together."}</p></section>`;
}
function goalSettings(d) {
  const { goalDays, reunionDate, goalUpdatedAt } = d.pair;
  return row(
    "Reunion and connected days",
    goalDays ? `${e(goalDays)} ${goalDays === 1 ? "day" : "days"}` : "",
    form(
      "goal",
      field(
        "Next reunion (optional)",
        "reunionDate",
        "date",
        `value="${e(reunionDate ?? "")}"`,
      ) +
        field(
          "Connected days per week (optional)",
          "goalDays",
          "number",
          `min="1" max="7" inputmode="numeric" value="${e(goalDays ?? "")}"`,
        ) +
        submit("Save"),
    ) +
      `<p class="note">Both of you can change this.${goalUpdatedAt ? ` Last saved: ${e(asLocal(goalUpdatedAt))}.` : ""}</p>`,
  );
}
export const shareTimeZone = (d) =>
  `<div class="actions">${button(`Share my time zone with ${d.pair.partner.name}`, "share-time-zone")}</div>`;
// Times of both cities only appear once each person has shared a time zone.
function timeZoneHint(d) {
  const { name, timeZone } = d.pair.partner;
  return (
    (d.me.timeZoneShared ? "" : shareTimeZone(d)) +
    (timeZone
      ? ""
      : `<p class="note">${e(name)} has not shared a time zone yet, so only your time is shown.</p>`)
  );
}
export function plan(d) {
  if (!d.pair)
    return (
      heading("Plan", "Goals and dates for the two of you.") +
      card(
        "Connect your accounts",
        '<p class="subtext">Start planning together with an invitation code. You decide what to share.</p><div class="actions">' +
          go("profile", "Connect with your partner") +
          "</div>",
        "hero",
      )
    );
  return (
    `<div class="heading"><h1>Plan</h1></div>` +
    reunion(d) +
    agenda(d) +
    `<div class="card rows">${row(
      "Suggest a workout date",
      "",
      `<p class="subtext">Take a walk on the phone, do mobility exercises together, or work out independently at the same time.</p><div class="actions">${button("Phone walk", "sport-template", "secondary", "walk")}${button("Mobility", "sport-template", "secondary", "mobility")}${button("Parallel workout", "sport-template", "secondary", "parallel")}${button("Dancing", "sport-template", "secondary", "dance")}</div>` +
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
            `<label>Repeat<select name="weeks"><option value="1">Just once</option><option value="4">Weekly, 4 times</option><option value="8">Weekly, 8 times</option><option value="12">Weekly, 12 times</option></select></label>` +
            submit("Propose date", "primary"),
        ) +
        timeZoneHint(d),
    )}${row(
      "Suggest a cooking date",
      "",
      `<p class="subtext">Same recipe, two kitchens. Plan your evening or cook independently.</p>` +
        form(
          "meal",
          field(
            "Dish",
            "title",
            "text",
            'required maxlength="100" placeholder="Colourful vegetable bowl"',
          ) +
            dateField() +
            field("Time (optional)", "time", "time") +
            `<label>Recipe or shopping note<textarea name="notes" maxlength="1000" placeholder="Ingredients, idea or recipe link"></textarea></label>` +
            submit("Propose cooking date", "primary"),
        ),
    )}</div>` +
    section("Our week", connectedDays(d) + teamGoal(d), "team") +
    `<div class="card rows">${row(
      "Your weekly goal",
      d.me.personalGoalMinutes
        ? `${e(d.me.personalGoalMinutes)} min`
        : "No goal",
      personalGoalForm(d),
    )}${goalSettings(d)}${row("Shared minutes by week", "", trend(d.activityTotals ?? d.workouts, { sharedOnly: true }))}</div>`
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
      ? `<p class="code">${e(d.invite.code.replace(/(.{4})(?=.)/g, "$1 "))}</p><p class="small">Valid until ${e(asLocal(d.invite.expiresAt))}. The code works once.</p><div class="actions">${canShareText() ? button("Share code", "share-invite", "primary") : ""}${button("Copy code", "copy-invite")}</div>${d.codeRequired ? '<p class="note">New accounts also need the access code for registration. Send it separately.</p>' : ""}`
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
const pictureBadge =
  '<span class="picture-badge" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span>';
function profileHeader(d, mine) {
  const since = new Date();
  since.setDate(since.getDate() - 27);
  const recent = mine.filter((w) => w.date >= localDay(since));
  const sum = (key) => recent.reduce((total, w) => total + (w[key] ?? 0), 0);
  const partner = d.pair?.partner;
  return `<section class="card profile-card"><div class="profile-id"><label class="file-button profile-picture">${avatar(d.me)}${pictureBadge}<span class="sr-only">${d.me.photoId ? "Change" : "Add"} your profile picture</span><input type="file" accept="image/*" data-profile-photo></label>${partner ? avatar(partner, "partner") : ""}<div><h1>${e(d.me.name)}</h1><p class="subtext">${partner ? `Team with ${e(partner.name)}` : "Not connected yet"}</p></div></div><p class="eyebrow">Your last 4 weeks</p><dl class="figures">${figure("Activities", recent.length)}${figure("Time", hours(sum("minutes")))}${figure("Distance", sum("meters") ? kilometres(sum("meters")) : "–")}</dl></section>`;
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
const setting = (label, value, body, cls = "") =>
  `<details class="setting ${cls}" name="profile-setting"><summary><span>${e(label)}</span><span class="setting-value">${value}</span></summary><div class="setting-body">${body}</div></details>`;

const pushText = {
  unsupported:
    "This browser cannot receive notifications. On an iPhone, add ZWEI to your Home Screen first and open it from there. This needs iOS 16.4 or later.",
  blocked:
    "Notifications are blocked for ZWEI. Allow them in the settings of your device, then open ZWEI again.",
  off: "Notifications are off on this device.",
  on: "Notifications are on for this device. They end when you sign out.",
};
function pushSettings(d, state) {
  const partner = e(d.pair?.partner.name ?? "your partner");
  const choice = (name, label) =>
    `<label class="check"><input type="checkbox" name="${name}"${d.push[name] ? " checked" : ""}><span>${label}</span></label>`;
  return setting(
    "Notifications",
    state === "on" ? "On" : "Off",
    `<p class="subtext">${pushText[state]}</p>${state === "off" ? `<div class="actions">${button("Turn on", "push-on", "solid")}</div>` : state === "on" ? `<div class="actions">${button("Turn off on this device", "push-off")}</div>` : ""}<h3 class="push-heading">Tell me about</h3>${form(
      "push-preferences",
      choice("posts", `Activities, meals and goals ${partner} shares`) +
        choice("messages", "Messages, check-ins and reactions") +
        choice("plans", "Workout and cooking dates") +
        submit("Save choices"),
    )}<p class="note">Notifications can appear on your lock screen. They say what happened, but never show a message or a health value.</p>`,
  );
}
function importSettings(d, key) {
  const { workoutImport: status } = d;
  const guide =
    '<a href="https://github.com/JoestHomann/zwei-app/blob/main/docs/APPLE-HEALTH.md" target="_blank" rel="noopener noreferrer">How to set up the shortcut</a>';
  return setting(
    "Workouts from Apple Health",
    status ? "On" : "Off",
    `<p class="subtext">A shortcut on your iPhone can add your Apple Watch workouts and Strava activities to ZWEI. They stay private until you share them.</p>` +
      (key
        ? `<p class="field-hint">Your import key</p><p class="import-key" translate="no">${e(key)}</p><div class="actions">${button("Copy key", "copy-import-key", "solid")}</div><p class="note">The key is shown only now. Paste it into the shortcut and keep it to yourself.</p>`
        : "") +
      (status
        ? `<p class="small">${status.usedAt ? `Last used ${e(asLocal(status.usedAt))}` : "Not used yet"}</p><div class="actions">${button("Create a new key", "import-key")}${button("Turn off", "import-off", "danger")}</div>`
        : `<div class="actions">${button("Create import key", "import-key", "solid")}</div>`) +
      `<p class="note">${guide}</p>`,
  );
}
export function profile(
  d,
  display = {},
  update = {},
  pushState = null,
  importKey = null,
) {
  const zone = deviceTimeZone();
  const mine = own(d, d.workouts);
  const partner = d.pair?.partner;
  const sharedRoutines = (d.routines ?? []).filter(
    (entry) => entry.ownerId === d.me.id && entry.checked && entry.shared,
  );
  return (
    profileHeader(d, mine) +
    (partner ? "" : card("Connect with your partner", connectPartner(d))) +
    personalBests(d, mine) +
    rowGroup("Goals", [
      setting(
        "Weekly activity",
        d.me.personalGoalMinutes
          ? `${e(d.me.personalGoalMinutes)} min`
          : "No goal",
        personalGoalForm(d),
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
    rowGroup("Account", [
      setting(
        "Profile picture",
        d.me.photoId ? "Added" : "Not set",
        `<p class="note">Your connected partner can see your picture. Without one, ZWEI shows your initial.</p><div class="actions"><label class="btn secondary file-button">${d.me.photoId ? "Change picture" : "Choose a picture"}<input type="file" accept="image/*" data-profile-photo></label>${d.me.photoId ? button("Remove picture", "remove-profile-photo", "danger") : ""}</div>`,
      ),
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
                ? shareChoice(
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
    rowGroup("App", [
      ...(d.push && pushState ? [pushSettings(d, pushState)] : []),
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
      importSettings(d, importKey),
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
    rowGroup("Privacy", [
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
