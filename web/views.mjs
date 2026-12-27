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
  weekStart,
} from "./domain.mjs";
const heading = (label, title, description) =>
  `<div class="heading"><p class="eyebrow">${e(label)}</p><h1>${e(title)}</h1><p class="subtext">${e(description)}</p></div>`;
const pill = (label, kind = "") =>
  `<span class="tag ${kind}">${e(label)}</span>`;
const card = (title, body, cls = "") =>
  `<section class="card ${cls}"><h2>${e(title)}</h2>${body}</section>`;
const button = (text, action, cls = "secondary", id = "") =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}">${e(text)}</button>`;
const submit = (text) =>
  `<button type="submit" class="primary full">${e(text)}</button>`;
const field = (label, name, type = "text", extra = "") =>
  `<label>${e(label)}<input name="${name}" type="${type}" ${extra}></label>`;
const form = (name, body) =>
  `<form class="form" data-form="${name}">${body}</form>`;
const empty = (text) => `<p class="empty">${e(text)}</p>`;
const list = (items, render, noItems) =>
  items.length
    ? `<ul class="list">${items.map((item) => `<li>${render(item)}</li>`).join("")}</ul>`
    : empty(noItems);
const go = (tab, label) =>
  `<a href="#${tab}" class="btn secondary full">${e(label)}</a>`;
const dateField = (label = "Datum", name = "date") =>
  field(label, name, "date", `required value="${localDay()}"`);
const nameOf = (d, id) =>
  id === d.me.id ? "Du" : (d.pair?.partner?.name ?? "Partner");
const isShared = (w) => w.shared === true || w.shared === 1;
const moodLabels = {
  good: "Mir geht’s gut",
  motivation: "Motivation wäre schön",
  together: "Lust auf etwas zusammen",
  support: "Heute brauche ich Rückhalt",
};
const sportStatus = {
  pending: "Vorgeschlagen",
  proposed: "Vorgeschlagen",
  accepted: "Bestätigt",
  declined: "Abgelehnt",
  cancelled: "Abgesagt",
  completed: "Abgeschlossen",
};
const mealStatus = {
  planned: "Geplant",
  cooked: "Gekocht",
  skipped: "Heute nicht",
  undecided: "Noch offen",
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
export function auth(mode, locked = false) {
  const back = button("Zur Anmeldung", "login-mode", "secondary full");
  if (mode === "check-email")
    return (
      heading(
        "Dein Konto",
        "E-Mail bestätigen",
        "Schau in deinem Postfach nach dem Bestätigungslink.",
      ) +
      card(
        "Ein Schritt fehlt noch",
        '<p class="subtext">Falls eine neue Bestätigung erforderlich ist, erhältst du eine E-Mail. Öffne den Link und bestätige mit deinem Passwort. Kein Link angekommen? Versuche nach einer Minute erneut, dich mit E-Mail und Passwort anzumelden.</p><div class="actions">' +
          back +
          "</div>",
      )
    );
  if (mode === "recover-sent")
    return (
      heading(
        "Dein Konto",
        "Prüfe dein Postfach",
        "Falls die Adresse zu einem bestätigten Konto gehört, erhältst du einen Wiederherstellungslink.",
      ) +
      card(
        "Passwort wiederherstellen",
        '<p class="subtext">Der Link ist 30 Minuten gültig. Prüfe bei Bedarf den Spam-Ordner. Du kannst einen neuen Link anfordern, wenn die E-Mail nicht ankommt.</p><div class="actions">' +
          button("Erneut anfordern", "recover-mode", "secondary full") +
          back +
          "</div>",
      )
    );
  if (mode === "recover")
    return (
      heading(
        "Dein Konto",
        "Passwort vergessen?",
        "Gib die bestätigte E-Mail-Adresse deines Kontos ein.",
      ) +
      card(
        "Link anfordern",
        form(
          "recover",
          field(
            "E-Mail",
            "email",
            "email",
            'required autocomplete="email" maxlength="254"',
          ) + submit("Wiederherstellungslink anfordern"),
        ) + `<div class="actions">${back}</div>`,
      )
    );
  if (mode === "verify")
    return (
      heading(
        "Dein Konto",
        "E-Mail bestätigen",
        "Bestätige die Adresse mit dem Passwort, das du für dieses Konto gewählt hast.",
      ) +
      card(
        "Bestätigung abschließen",
        form(
          "verify-email",
          field(
            "Dein Passwort",
            "password",
            "password",
            'required maxlength="128" autocomplete="current-password"',
          ) + submit("E-Mail-Adresse bestätigen"),
        ) + `<div class="actions">${back}</div>`,
      )
    );
  if (mode === "reset")
    return (
      heading(
        "Dein Konto",
        "Neues Passwort",
        "Wähle ein neues Passwort mit mindestens 12 Zeichen. Bisherige Sitzungen werden danach beendet.",
      ) +
      card(
        "Passwort zurücksetzen",
        form(
          "reset-password",
          field(
            "Neues Passwort",
            "password",
            "password",
            'required minlength="12" maxlength="128" autocomplete="new-password"',
          ) +
            field(
              "Passwort wiederholen",
              "passwordConfirmation",
              "password",
              'required minlength="12" maxlength="128" autocomplete="new-password"',
            ) +
            submit("Neues Passwort speichern"),
        ) + `<div class="actions">${back}</div>`,
      )
    );
  const signup = mode === "signup";
  return `<div class="auth-intro"><section class="card hero"><p class="eyebrow">Euer gemeinsamer Weg</p><h1>Zwei Städte.<br>Ein Team.</h1><p class="subtext">Bewegt euch zusammen, unterstützt einander und bleibt auf eurem eigenen Weg. Ohne Vergleiche, ohne Druck.</p></section><div class="auth-options">${button("Anmelden", "login-mode", signup ? "secondary" : "primary")}${button("Registrieren", "signup-mode", signup ? "primary" : "secondary")}</div>${card(signup ? "Dein Konto erstellen" : "Willkommen zurück", form(signup ? "register" : "login", (signup ? field("Dein Name", "name", "text", 'required maxlength="60" autocomplete="given-name"') : "") + field("E-Mail", "email", "email", 'required autocomplete="email" maxlength="254"') + field("Passwort", "password", "password", `required minlength="${signup ? "12" : "1"}" maxlength="128" autocomplete="${signup ? "new-password" : "current-password"}"`) + (signup ? field("Zugangs-Code (falls erforderlich)", "code", "text", 'autocomplete="off"') : "") + submit(signup ? "Konto erstellen" : "Anmelden")) + (signup ? '<p class="note">Bestätige deine E-Mail-Adresse, bevor du dich anmeldest.</p>' : `<div class="actions">${button("Passwort vergessen?", "recover-mode", "secondary full")}</div>`) + `<p class="note">${locked ? "Die vorherige Ansicht wurde gesperrt. Bitte melde dich erneut an." : "Jede Person hat ein eigenes Konto. Gewichtsangaben bleiben privat."}</p>`)}</div>`;
}
export function nav(active) {
  const tabs = [
    ["today", "⌂", "Heute"],
    ["activity", "↗", "Aktivität"],
    ["together", "∞", "Zusammen"],
    ["profile", "○", "Profil"],
  ];
  return tabs
    .map(
      ([tab, icon, name]) =>
        `<a href="#${tab}" class="nav-item" ${active === tab ? 'aria-current="page"' : ""}><span class="nav-icon" aria-hidden="true">${icon}</span>${name}</a>`,
    )
    .join("");
}
const workoutKinds = [
  "Spazieren",
  "Laufen",
  "Radfahren",
  "Krafttraining",
  "Yoga / Mobility",
  "Schwimmen",
  "Sonstiges",
];
function workoutForm(d, workout = null) {
  const kinds =
    workout && !workoutKinds.includes(workout.kind)
      ? [...workoutKinds, workout.kind]
      : workoutKinds;
  return form(
    workout ? "workout-edit" : "workout",
    `<label>Was hast du gemacht?<select name="kind" required>${kinds.map((kind) => `<option${kind === workout?.kind ? " selected" : ""}>${e(kind)}</option>`).join("")}</select></label>` +
      field(
        "Dauer in Minuten",
        "minutes",
        "number",
        `required min="1" max="1440" placeholder="30" value="${e(workout?.minutes ?? "")}"`,
      ) +
      field(
        "Datum",
        "date",
        "date",
        `required value="${e(workout?.date ?? localDay())}"`,
      ) +
      (workout
        ? `<p class="note">${isShared(workout) ? "Geteilt · Änderungen sind auch für deinen Partner sichtbar." : "Privat · Nur du siehst diesen Eintrag."}</p>`
        : d.pair
          ? `<label class="check"><input type="checkbox" name="shared"><span>Mit ${e(d.pair.partner.name)} teilen<br><span class="field-hint">Nur diese Aktivität erscheint im gemeinsamen Fortschritt.</span></span></label>`
          : '<p class="note">Diese Aktivität ist privat.</p>') +
      (workout
        ? `<div class="actions">${submit("Änderungen speichern")}${button("Abbrechen", "cancel-workout-edit")}</div>`
        : submit("Aktivität speichern")),
  );
}
function trend(workouts, options) {
  const values = activityTrend(workouts, options),
    max = Math.max(1, ...values.map((v) => v.value));
  return `<div class="chart" role="img" aria-label="${e(values.map((v) => v.label + ": " + v.value + " Minuten").join(", "))}">${values.map((v) => `<div class="chart-col" style="height:${Math.max(2, Math.round((v.value / max) * 100))}%"></div>`).join("")}</div><div class="chart-labels" aria-hidden="true">${values.map((v, i) => `<span>${i % 2 === 0 || i === 7 ? e(v.label) : ""}</span>`).join("")}</div><details><summary>Wochenwerte anzeigen</summary>${list(values, (v) => `<div class="row"><span>${e(v.label)}</span><strong>${v.value} Min.</strong></div>`, "")}</details>`;
}
function progressBar(total, target, label) {
  const fill = percent(total, target);
  return `<div class="progress" role="progressbar" aria-label="${e(label)}" aria-valuenow="${fill}" aria-valuemin="0" aria-valuemax="100" aria-valuetext="${e(`${total} von ${target} Min. (${goalPercentage(total, target)} %)`)}"><span style="width:${fill}%"></span></div>`;
}
function goal(d) {
  const total = weeklyMinutes(d.activityTotals ?? d.workouts, {
      sharedOnly: true,
    }),
    target = Number(d.pair?.goalMinutes) || 0;
  return card(
    "Unser Wochenziel",
    `<div class="row"><span class="big">${total} <small>Min.</small></span>${pill(target ? `${goalPercentage(total, target)} %` : "Kein Ziel")}</div>${target ? `<p class="subtext">Ziel: ${target} Min.</p>${progressBar(total, target, "Gemeinsame Bewegungszeit")}` : '<p class="subtext">Ihr könnt unter Zusammen freiwillig ein Wochenziel festlegen.</p>'}<p class="subtext">Nur bewusst geteilte Aktivitäten zählen. Jeder Schritt ist wertvoll.</p>`,
    "hero",
  );
}
const kgLabel = (kg) => Number(kg).toLocaleString("de-DE") + " kg";
function personalProgress(d, my) {
  const goal = d.me.personalGoalMinutes;
  const partner = d.pair?.partner;
  const weight = d.weights.at(0);
  const weightCard = `<section class="card stat"><p class="eyebrow">Dein Gewicht</p><div class="value">${weight ? e(kgLabel(weight.kg)) : "–"}</div><div class="small">Nur für dich${d.me.weightGoalKg != null ? ` · Ziel ${e(kgLabel(d.me.weightGoalKg))}` : ""}</div></section>`;
  const personal = `<section class="card stat"><p class="eyebrow">Deine Woche</p><div class="value">${my} min</div><div class="small">Deine ganze Aktivität${goal ? ` · Ziel ${e(goal)} Min. · ${goalPercentage(my, goal)} %` : ""}</div>${goal ? progressBar(my, goal, "Dein Wochenziel") : ""}</section>`;
  if (!partner) return `<div class="grid">${personal}${weightCard}</div>`;
  const shared = weeklyMinutes(d.activityTotals ?? d.workouts, {
    ownerId: partner.id,
    sharedOnly: true,
  });
  const sharedGoal = partner.sharedGoalMinutes;
  const partnerCard = `<section class="card stat"><p class="eyebrow">${e(partner.name)}</p><div class="value">${shared} min</div><div class="small">Geteilte Bewegung${sharedGoal ? ` · Geteiltes Ziel ${e(sharedGoal)} Min. · ${goalPercentage(shared, sharedGoal)} %` : ""}</div>${sharedGoal ? progressBar(shared, sharedGoal, "Geteilte Minuten zum Wochenziel") : ""}</section>`;
  return `<div class="grid">${personal}${partnerCard}</div>${weightCard}`;
}
const routineLabels = {
  movement: "Etwas Bewegung",
  food: "Bewusst gegessen",
  rest: "Zeit für Erholung",
};
function routineCard(d) {
  const date = localDay(),
    entries = d.routines ?? [];
  const ownEntries = entries.filter(
    (x) => x.ownerId === d.me.id && x.date === date,
  );
  const other = d.pair
    ? entries.filter(
        (x) =>
          x.ownerId !== d.me.id && x.date === date && x.checked && x.shared,
      )
    : [];
  return card(
    "Kleine Schritte heute",
    `<p class="subtext">Du entscheidest, was heute passt. Nur ausdrücklich geteilte Schritte sind für dein Team sichtbar.</p><ul class="list">${Object.entries(
      routineLabels,
    )
      .map(([kind, label]) => {
        const value = ownEntries.find((x) => x.kind === kind);
        const checked = Boolean(value?.checked),
          shared = Boolean(value?.shared);
        return `<li><div class="row"><button type="button" class="routine-toggle ${checked ? "routine-done" : ""}" aria-pressed="${checked}" data-action="routine-toggle" data-id="${kind}"><span class="routine-mark" aria-hidden="true">${checked ? "✓" : "○"}</span>${e(label)}</button>${checked && d.pair ? button(shared ? "Privat machen" : "Teilen", shared ? "routine-unshare" : "routine-share", "secondary", kind) : ""}</div>${checked ? `<p class="note">${shared ? "Geteilt" : "Privat"}</p>` : ""}</li>`;
      })
      .join(
        "",
      )}</ul>${other.length ? `<p class="note">${e(d.pair.partner.name)} hat geteilt: ${e(other.map((r) => routineLabels[r.kind]).join(", "))}.</p>` : ""}`,
  );
}
function connectedCard(d) {
  const days = connectedWeek(d.pair?.connectedDays ?? []),
    count = days.filter((x) => x.connected).length,
    target = d.pair?.goalDays;
  return card(
    "Gemeinsame Tage diese Woche",
    `<div class="row"><span class="big">${count} <small>von ${target ?? 7}</small></span>${pill(target ? "Euer Ziel" : "Kein Tagesziel")}</div><div class="week-dots" role="img" aria-label="${e(days.map((day, i) => ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i] + ": " + (day.connected ? "beide verbunden" : "noch offen")).join(", "))}">${days.map((day, i) => `<span><b class="${day.connected ? "connected" : ""}">${day.connected ? "✓" : "·"}</b>${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i]}</span>`).join("")}</div><p class="subtext">Ein Tag zählt, wenn beide eine Aktivität oder einen kleinen Schritt ausdrücklich teilen. Keine Gewichtsvergleiche, kein Muss.</p>${days.some((x) => x.day === localDay() && x.connected) ? '<p class="tag">Heute verbunden!</p>' : ""}`,
  );
}
function highFiveCard(d) {
  const incoming = d.encouragements.find(
    (signal) => signal.ownerId === d.pair.partner.id,
  );
  return card(
    "Ein High Five für euch",
    (incoming
      ? `<p class="subtext">Letztes Zeichen von ${e(d.pair.partner.name)}</p><p><strong>${e(incoming.text)}</strong><br><span class="small">${e(asLocal(incoming.date))}</span></p>`
      : `<p class="subtext">Zeig ${e(d.pair.partner.name)}, dass du an eure kleinen Erfolge denkst.</p>`) +
      `<div class="actions">${button("High Five senden", "high-five", "primary full")}</div>`,
  );
}
export function today(d) {
  const my = weeklyMinutes(d.activityTotals ?? d.workouts, {
      ownerId: d.me.id,
    }),
    reunion = d.pair?.reunionDate;
  const date = d.dates
    .filter(
      (x) =>
        ["pending", "proposed", "accepted"].includes(x.status) &&
        new Date(x.date) > new Date(),
    )
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const meal = d.meals
    .filter((x) => x.date >= localDay())
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  return (
    heading(
      "Dein Tag",
      `Hallo, ${d.me.name}!`,
      d.pair
        ? `Heute seid ihr ein Team, auch aus zwei Städten.`
        : "Gemeinsam beginnt mit deinem eigenen Schritt.",
    ) +
    (d.pair
      ? goal(d)
      : card(
          "Zwei Städte. Ein Team.",
          '<p class="subtext">Verbinde dich mit deiner Lieblingsperson und teilt eure kleinen Erfolge.</p><div class="actions">' +
            go("profile", "Partner verbinden") +
            "</div>",
          "hero",
        )) +
    personalProgress(d, my) +
    card("Heute bewegt?", workoutForm(d)) +
    routineCard(d) +
    (d.pair ? highFiveCard(d) : "") +
    (d.pair ? connectedCard(d) : "") +
    (d.pair?.journey
      ? card(
          "Euer Weg zum Wiedersehen",
          `<div class="row"><strong>${d.pair.journey.totalMinutes} / ${d.pair.journey.targetMinutes} Min.</strong>${pill(goalPercentage(d.pair.journey.totalMinutes, d.pair.journey.targetMinutes) + " %")}</div>${progressBar(d.pair.journey.totalMinutes, d.pair.journey.targetMinutes, "Symbolischer gemeinsamer Weg")}<p class="note">Nur bewusst geteilte Bewegungsminuten.</p>`,
        )
      : "") +
    (reunion
      ? card(
          "Bis zum Wiedersehen",
          `<div class="big">${Math.max(0, dayCount(reunion))} <small>Tage</small></div><p class="subtext">${e(asDay(reunion))} · Euer nächster gemeinsamer Moment.</p>`,
        )
      : "") +
    (date || meal
      ? card(
          "Nächster gemeinsamer Moment",
          (date
            ? `<p><strong>${e(date.title)}</strong><br><span class="small">${e(asLocal(date.date))}</span></p>`
            : "") +
            (meal
              ? `<p><strong>${e(meal.title)}</strong><br><span class="small">${e(asDay(meal.date))} · Koch-Date</span></p>`
              : "") +
            go("together", "Gemeinsam planen"),
        )
      : "") +
    (d.pair
      ? card(
          "Wie fühlst du dich heute?",
          form(
            "checkin",
            `<label>Für deinen Partner sichtbar<select name="mood">${Object.entries(
              moodLabels,
            )
              .map(([v, t]) => `<option value="${v}">${e(t)}</option>`)
              .join("")}</select></label>` + submit("Check-in teilen"),
          ),
        )
      : "")
  );
}
function weightTrend(weights) {
  const values = [...weights]
    .reverse()
    .slice(-8)
    .filter((w) => Number.isFinite(Number(w.kg)));
  if (values.length < 2) return "";
  const nums = values.map((w) => Number(w.kg)),
    lo = Math.min(...nums) - 1,
    hi = Math.max(...nums) + 1;
  const points = nums.map((n, i) => [
    12 + (i * 296) / (nums.length - 1),
    90 - ((n - lo) / (hi - lo)) * 70,
  ]);
  const line = points.map((p) => p.join(",")).join(" ");
  return `<div class="weight-chart"><p class="note">Letzte ${values.length} Einträge · Achse ${lo.toFixed(1)}–${hi.toFixed(1)} kg</p><svg viewBox="0 0 320 100" role="img" aria-label="${e(values.map((w) => asDay(w.date) + ": " + w.kg + " kg").join(", "))}"><path d="M12 90H308" stroke="#dce1d7"/><polyline points="${line}" stroke="#416f50" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>${points.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#416f50"/>`).join("")}</svg></div>`;
}
const historyFilters = {
  all: "Alle Einträge",
  week: "Diese Woche",
  shared: "Geteilt",
  private: "Privat",
};
export function workoutHistory(d, { filter = "all", editingId = null } = {}) {
  const my = own(d, d.workouts).sort((a, b) => b.date.localeCompare(a.date));
  const start = weekStart();
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const visible = my.filter((w) => {
    if (filter === "week")
      return w.date >= localDay(start) && w.date < localDay(end);
    if (filter === "shared") return isShared(w);
    if (filter === "private") return !isShared(w);
    return true;
  });
  return (
    '<p class="note">Bis zu 500 deiner neuesten Einträge. Vollständige eigene Daten im Profil exportierbar.</p>' +
    `<div class="form"><label>Verlauf filtern<select data-workout-filter ${editingId ? "disabled" : ""}>${Object.entries(
      historyFilters,
    )
      .map(
        ([key, label]) =>
          `<option value="${key}"${key === filter ? " selected" : ""}>${e(label)}</option>`,
      )
      .join("")}</select></label></div>` +
    `<p class="small history-count" role="status">${visible.length} ${visible.length === 1 ? "Aktivität" : "Aktivitäten"}</p>` +
    list(
      visible,
      (w) =>
        `<div class="list-title">${e(w.kind)} · ${e(w.minutes)} Min.</div><div class="small">${e(asDay(w.date))}</div>${pill(isShared(w) ? "Geteilt" : "Privat", isShared(w) ? "" : "private")}` +
        (w.id === editingId
          ? `<div class="workout-editor">${workoutForm(d, w)}</div>`
          : `<div class="actions workout-actions">${button("Bearbeiten", "edit-workout", "secondary icon-btn", w.id)}${d.pair ? button(isShared(w) ? "Privat machen" : "Teilen", isShared(w) ? "unshare-workout" : "share-workout", "secondary icon-btn", w.id) : ""}${button("Löschen", "delete-workout", "danger icon-btn", w.id)}</div>`),
      my.length
        ? "Keine Aktivitäten für diesen Filter."
        : "Noch keine Aktivität erfasst.",
    )
  );
}
export function activity(d, historyOptions = {}) {
  const weights = [...d.weights].sort((a, b) => b.date.localeCompare(a.date));
  return (
    heading(
      "Dein eigener Weg",
      "Aktivität",
      "Bewegung und Fortschritt ganz in deinem Rhythmus.",
    ) +
    card("Aktivität erfassen", workoutForm(d)) +
    card(
      "Deine acht Wochen",
      `<p class="subtext">Alle deine erfassten Bewegungsminuten.</p>${trend(d.activityTotals ?? d.workouts, { ownerId: d.me.id })}`,
    ) +
    card(
      "Trainingsverlauf",
      `<div data-workout-history>${workoutHistory(d, historyOptions)}</div>`,
    ) +
    card(
      "Gewicht · nur für dich",
      `<p class="subtext">Optional und privat. Dein Partner sieht keine Werte.</p>` +
        (d.me.weightGoalKg != null
          ? `<p class="note">Dein persönliches Ziel: ${e(kgLabel(d.me.weightGoalKg))}</p>`
          : "") +
        form(
          "weight",
          field(
            "Gewicht in kg",
            "kg",
            "number",
            'required min="20" max="500" step="0.1"',
          ) +
            dateField() +
            submit("Gewicht speichern"),
        ) +
        weightTrend(weights) +
        list(
          weights,
          (w) =>
            `<div class="row"><div><strong>${e(kgLabel(w.kg))}</strong><div class="small">${e(asDay(w.date))}</div></div>${button("Löschen", "delete-weight", "danger icon-btn", w.id)}</div>`,
          "Noch keine Gewichtsangaben.",
        ),
    )
  );
}
function sportCards(d) {
  const ordered = [...d.dates].sort((a, b) => a.date.localeCompare(b.date));
  const active = ordered.filter((x) =>
    ["pending", "proposed", "accepted"].includes(x.status),
  );
  const past = ordered.filter((x) => !active.includes(x));
  function sport(x) {
    const mine = x.creatorId === d.me.id,
      complete = (x.completedBy ?? []).includes(d.me.id),
      partnerComplete = (x.completedBy ?? []).includes(d.pair.partner.id),
      ready = (x.readyBy ?? []).includes(d.me.id),
      bothReady = (x.readyBy ?? []).length === 2,
      pending = ["pending", "proposed"].includes(x.status);
    let actions = "";
    if (pending && !mine)
      actions +=
        button("Annehmen", "date-accept", "primary", x.id) +
        button("Ablehnen", "date-decline", "secondary", x.id);
    if (
      (pending && mine) ||
      (x.status === "accepted" && !complete && !partnerComplete)
    )
      actions += button("Absagen", "date-cancel", "danger", x.id);
    if (x.status === "accepted" && !complete) {
      if (new Date(x.date) > new Date())
        actions += button(
          ready ? "Bereit zurückziehen" : "Ich bin bereit",
          ready ? "date-unready" : "date-ready",
          "secondary",
          x.id,
        );
      actions += button(
        "Als erledigt markieren",
        "date-complete",
        "primary",
        x.id,
      );
    }
    const canShift =
      ["proposed", "accepted"].includes(x.status) &&
      !complete &&
      !partnerComplete;
    const shift = canShift
      ? `<details><summary>Termin verschieben</summary>${form("reschedule", `<input type="hidden" name="id" value="${e(x.id)}">` + field("Neuer Termin", "date", "datetime-local", `required value="${localDateTime(x.date)}"`) + field("Neue Dauer in Minuten", "minutes", "number", `required min="1" max="240" value="${x.minutes}"`) + submit("Änderung vorschlagen"))}<p class="note">Die andere Person bestätigt den geänderten Termin erneut.</p></details>`
      : "";
    if (x.status === "accepted" && new Date(x.date) > new Date())
      actions += button("Kalenderdatei", "date-calendar", "secondary", x.id);
    return `<article><div class="row"><h3>${e(x.title)}</h3>${pill(sportStatus[x.status] ?? x.status, pending ? "pending" : "")}</div><p class="small">${e(asLocal(x.date))} · ${e(x.minutes)} Min. · Von ${e(nameOf(d, x.creatorId))}</p>${complete || partnerComplete ? `<p class="note">${complete ? "Du: fertig" : "Du: offen"} · ${e(d.pair.partner.name)}: ${partnerComplete ? "fertig" : "offen"}</p>` : ""}${bothReady ? '<p class="tag">Ihr seid beide bereit!</p>' : ""}${x.status === "accepted" && !complete ? `<div class="timer" data-timer-id="${e(x.id)}" data-scheduled="${e(x.date)}" data-minutes="${Number(x.minutes)}"><div class="meter" data-timer-display>${String(x.minutes).padStart(2, "0")}:00</div><div class="actions">${button("Start / Pause", "timer-toggle", "secondary", x.id)}${button("Zurücksetzen", "timer-reset", "secondary", x.id)}</div><p class="note">Dein lokaler Timer. Er startet nicht automatisch und speichert keine Trainingszeit.</p></div>` : ""}<div class="actions">${actions}</div>${shift}</article>`;
  }
  return (
    list(active, sport, "Noch kein gemeinsamer Sport-Termin.") +
    (past.length
      ? `<details><summary>Vergangene Termine (${past.length})</summary>${list(past, sport, "")}</details>`
      : "")
  );
}
function meals(d) {
  return list(
    [...d.meals].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30),
    (x) =>
      `<article><div class="row"><h3>${e(x.title)}</h3>${pill(asDay(x.date))}</div>${x.notes ? `<p class="subtext">${e(x.notes)}</p>` : ""}<p class="small">Du: ${e(mealStatus[x.state] ?? x.state ?? "Offen")} · ${e(d.pair.partner.name)}: ${e(mealStatus[x.partnerState] ?? x.partnerState ?? "Offen")}</p><div class="actions">${Object.entries(
        mealStatus,
      )
        .filter(([v]) => v !== "undecided")
        .map(([v, t]) =>
          button(t, "meal-" + v, x.state === v ? "primary" : "secondary", x.id),
        )
        .join(
          "",
        )}${x.creatorId === d.me.id ? button("Plan löschen", "meal-delete", "danger", x.id) : ""}</div></article>`,
    "Noch kein Koch-Date geplant.",
  );
}
function journeyCard(d) {
  const j = d.pair?.journey;
  const progress = j ? percent(j.totalMinutes, j.targetMinutes) : 0;
  return card(
    "Distanz überwinden",
    `<p class="subtext">Ein symbolischer Weg zum Wiedersehen. Jede bewusst geteilte Bewegungsminute bringt euer Team weiter – ohne GPS oder geschätzte Kilometer.</p>${j ? `<div class="journey-road" aria-hidden="true"><span>●</span><div class="journey-line"><div style="width:${progress}%"></div><span class="journey-dot" style="left:${progress}%"></span></div><span>♥</span></div><div class="row"><strong>${j.totalMinutes} / ${j.targetMinutes} Min.</strong>${pill(goalPercentage(j.totalMinutes, j.targetMinutes) + " %")}</div><p class="note">Seit ${e(asDay(j.startDay))}${d.pair.reunionDate ? " · Wiedersehen: " + e(asDay(d.pair.reunionDate)) : ""}</p>` : ""}${form("journey", field("Startdatum", "startDay", "date", `required value="${e(j?.startDay ?? localDay())}"`) + field("Gemeinsames Minutenziel (optional)", "targetMinutes", "number", `min="1" max="100000" value="${e(j?.targetMinutes ?? "")}"`) + submit(j ? "Weg aktualisieren" : "Weg starten"))}<p class="note">Keine Empfehlung für Trainingsdauer. Lasst das Ziel leer, wenn ihr keinen Weg verfolgen möchtet.</p>`,
  );
}
export function together(d) {
  if (!d.pair)
    return (
      heading("Euer Team", "Zusammen", "Zwei Menschen. Gemeinsame Momente.") +
      card(
        "Verbindet eure Konten",
        '<p class="subtext">Mit einem Einladungscode beginnt euer gemeinsamer Weg. Ihr entscheidet selbst, was ihr teilt.</p><div class="actions">' +
          go("profile", "Partner verbinden") +
          "</div>",
        "hero",
      )
    );
  const contributions = [d.me, d.pair.partner].map((person) => ({
    name: nameOf(d, person.id),
    minutes: weeklyMinutes(d.activityTotals ?? d.workouts, {
      ownerId: person.id,
      sharedOnly: true,
    }),
  }));
  return (
    heading(
      "Euer Team",
      "Zusammen",
      `Du und ${d.pair.partner.name}: gemeinsam, auch wenn euch Kilometer trennen.`,
    ) +
    goal(d) +
    card(
      "Eure Beiträge diese Woche",
      '<p class="subtext">Geteilte Bewegungsminuten für euer Team.</p>' +
        list(
          contributions,
          (person) =>
            `<div class="row"><span>${e(person.name)}</span><strong>${person.minutes} Min.</strong></div>`,
          "",
        ),
    ) +
    connectedCard(d) +
    journeyCard(d) +
    card(
      "Eure Bewegung · 8 Wochen",
      `<p class="subtext">Gemeinsam geteilte Minuten statt Wettbewerb.</p>${trend(d.activityTotals ?? d.workouts, { sharedOnly: true })}`,
    ) +
    card(
      "Geteilte Aktivitäten",
      list(
        d.workouts.filter(isShared).slice(0, 20),
        (w) =>
          `<div class="row"><div><strong>${e(nameOf(d, w.ownerId))}: ${e(w.kind)}</strong><div class="small">${e(asDay(w.date))}</div></div><strong>${e(w.minutes)} Min.</strong></div>`,
        "Noch keine geteilte Aktivität.",
      ),
    ) +
    card(
      "Gemeinsame Ziele",
      form(
        "goal",
        field(
          "Wochenziel in Minuten (optional)",
          "goalMinutes",
          "number",
          `min="1" max="10080" value="${e(d.pair.goalMinutes ?? "")}"`,
        ) +
          field(
            "Gemeinsame Tage als Wochenziel (optional)",
            "goalDays",
            "number",
            `min="1" max="7" value="${e(d.pair.goalDays ?? "")}"`,
          ) +
          field(
            "Nächstes Wiedersehen (optional)",
            "reunionDate",
            "date",
            `value="${e(d.pair.reunionDate ?? "")}"`,
          ) +
          submit("Ziele speichern"),
      ) +
        `<p class="note">Beide können die gemeinsamen Ziele ändern.${d.pair.goalUpdatedAt ? ` Zuletzt gespeichert: ${e(asLocal(d.pair.goalUpdatedAt))}.` : ""} Lass das Wochenziel leer, wenn ihr ohne Minutenziel aktiv seid.</p>`,
    ) +
    card(
      "Ein Sport-Date planen",
      `<p class="subtext">Spazieren und telefonieren, gemeinsam Mobility machen oder zur gleichen Zeit unabhängig trainieren.</p><div class="actions">${button("Telefon-Spaziergang", "sport-template", "secondary", "walk")}${button("Mobility", "sport-template", "secondary", "mobility")}${button("Parallel-Workout", "sport-template", "secondary", "parallel")}${button("Tanzen", "sport-template", "secondary", "dance")}</div>` +
        form(
          "sport-date",
          field(
            "Was ist euer Plan?",
            "title",
            "text",
            'required maxlength="100" placeholder="Spaziergang am Telefon"',
          ) +
            field(
              "Termin (deine Ortszeit)",
              "date",
              "datetime-local",
              "required",
            ) +
            field(
              "Dauer in Minuten",
              "minutes",
              "number",
              'required min="1" max="240" value="20"',
            ) +
            submit("Termin vorschlagen"),
        ) +
        sportCards(d),
      "date-card",
    ) +
    card(
      "Ein Koch-Date planen",
      `<p class="subtext">Dasselbe Rezept, zwei Küchen. Plant euren Abend oder kocht unabhängig voneinander.</p>` +
        form(
          "meal",
          field(
            "Gericht",
            "title",
            "text",
            'required maxlength="100" placeholder="Bunte Gemüse-Bowl"',
          ) +
            dateField() +
            `<label>Rezept oder Einkaufsnotiz<textarea name="notes" maxlength="500" placeholder="Zutaten, Idee oder Rezeptlink"></textarea></label>` +
            submit("Koch-Date vorschlagen"),
        ) +
        meals(d),
      "meal-card",
    ) +
    card(
      "Eine kleine Ermutigung",
      `<p class="subtext">Auch eine Nachricht kann viel bewegen.</p>` +
        form(
          "encouragement",
          `<label>Signal wählen<select name="text"><option>Ich bin stolz auf dich!</option><option>Du schaffst das.</option><option>${e(highFiveText)}</option><option>Ich denke an dich.</option></select></label>` +
            submit("Ermutigung senden"),
        ) +
        list(
          d.encouragements.slice(0, 8),
          (x) =>
            `<div><strong>${e(nameOf(d, x.ownerId))}</strong> · ${e(x.text)}<div class="small">${e(asDay(x.date))}</div></div>`,
          "Noch keine Ermutigungen.",
        ),
    ) +
    card(
      "Eure Check-ins",
      list(
        d.checkins.slice(0, 10),
        (x) =>
          `<div><strong>${e(nameOf(d, x.ownerId))}</strong> · ${e(moodLabels[x.mood] ?? x.mood)}<div class="small">${e(asDay(x.date))}</div></div>`,
        "Noch keine gemeinsamen Check-ins.",
      ),
    )
  );
}
export function profile(d) {
  return (
    heading(
      "Deine Einstellungen",
      "Profil",
      "Dein Konto. Deine Entscheidung, was du teilst.",
    ) +
    card(
      "Dein Profil",
      `<p class="subtext">${e(d.me.email)} ${d.me.emailVerifiedAt ? pill("Bestätigt") : ""}</p>` +
        form(
          "profile",
          field(
            "Anzeigename",
            "name",
            "text",
            `required maxlength="80" autocomplete="given-name" value="${e(d.me.name)}"`,
          ) + submit("Namen speichern"),
        ) +
        '<p class="note">Dein Name ist für deine verbundene Person sichtbar.</p>',
    ) +
    card(
      "Dein persönliches Ziel",
      `<p class="subtext">Freiwillig und von dir gewählt. Lass das Feld leer, wenn du kein Ziel möchtest.</p>` +
        form(
          "personal-goal",
          field(
            "Aktive Minuten pro Woche (optional)",
            "minutes",
            "number",
            `min="1" max="10080" value="${e(d.me.personalGoalMinutes ?? "")}"`,
          ) +
            (d.pair
              ? `<label class="check"><input type="checkbox" name="shared"${d.me.personalGoalShared ? " checked" : ""}><span>Ziel mit ${e(d.pair.partner.name)} teilen<br><span class="field-hint">Nur der Zielwert wird freigegeben. Private Aktivitäten und Minuten bleiben privat.</span></span></label>`
              : '<p class="note">Dein Wochenziel ist privat.</p>') +
            submit("Persönliches Ziel speichern"),
        ),
    ) +
    card(
      "Dein privates Gewichtsziel",
      '<p class="subtext">Optional und nur für dich sichtbar. Du kannst dein selbst gewähltes Ziel jederzeit ändern oder entfernen.</p>' +
        form(
          "weight-goal",
          field(
            "Gewichtsziel in kg (optional)",
            "kg",
            "number",
            `min="20" max="500" step="0.001" value="${e(d.me.weightGoalKg ?? "")}"`,
          ) + submit("Gewichtsziel speichern"),
        ),
    ) +
    (d.pair
      ? card(
          "Dein Team",
          `<p class="subtext">Verbunden mit <strong>${e(d.pair.partner.name)}</strong>.</p><div class="actions">${button("Verbindung trennen", "disconnect", "danger")}</div><p class="note">Dein eigenes Konto und private Fortschritte bleiben erhalten.</p>`,
        )
      : card(
          "Partner verbinden",
          `<p class="subtext">Erstelle einen zeitlich begrenzten Einladungscode oder gib den Code deiner Lieblingsperson ein.</p>` +
            (d.invite
              ? `<p class="code">${e(d.invite.code)}</p><p class="small">Gültig bis ${e(asLocal(d.invite.expiresAt))}</p>`
              : "") +
            `<div class="actions">${button("Einladungscode erstellen", "invite", "primary")}</div><hr style="border:0;border-top:1px solid var(--line);margin:18px 0">` +
            form(
              "join",
              field(
                "Einladungscode",
                "code",
                "text",
                'required maxlength="100" autocomplete="off"',
              ) + submit("Mit Partner verbinden"),
            ),
        )) +
    card(
      "Datenschutz und Konto",
      `<p class="subtext">Lade deine eigenen Kontodaten herunter oder melde dich auf diesem Gerät ab.</p><div class="actions">${button("Aktualisieren", "refresh")}${button("Meine Daten exportieren", "export")}${button("Abmelden", "logout", "danger")}</div>`,
    ) +
    card(
      "Konto löschen",
      `<p class="subtext">Deine Daten werden endgültig gelöscht. Eine bestehende Verbindung wird getrennt.</p>` +
        form(
          "account-delete",
          field(
            "Passwort bestätigen",
            "password",
            "password",
            'required autocomplete="current-password"',
          ) +
            '<button type="submit" class="danger full">Konto unwiderruflich löschen</button>',
        ),
    ) +
    card(
      "ZWEI auf deinem Handy",
      '<p class="subtext">Öffne ZWEI im Browser. Auf iOS: Teilen → Zum Home-Bildschirm. Auf Android: Browsermenü → App installieren. Ein erreichbarer HTTPS-Server ist dafür erforderlich.</p>',
    )
  );
}
