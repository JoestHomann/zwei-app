import { calendarEvent } from "./calendar.mjs";
import { request, ApiError } from "./api.mjs";
import { escape, highFiveText, localDay, safeTab } from "./domain.mjs";
import {
  auth,
  nav,
  today,
  activity,
  together,
  profile,
  workoutHistory,
} from "./views.mjs";

const main = document.querySelector("#main"),
  navNode = document.querySelector("#nav"),
  noticeNode = document.querySelector("#notice"),
  context = document.querySelector("#header-context");
const view = { today, activity, together, profile };
let invite = null;
let data = null,
  mode = "login",
  authToken = null,
  locked = false,
  recovery = false,
  busy = false,
  generation = 0,
  refreshInFlight = false;
const actorKey = "zwei-actor-v1",
  lockKey = "zwei-local-lock-v1";
const readSession = (key) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
const saveSession = (key, value) => {
  try {
    sessionStorage.setItem(key, value);
    return sessionStorage.getItem(key) === value;
  } catch {
    return false;
  }
};
const storedActor = () => readSession(actorKey);
const timers = new Map();
const historyOptions = { filter: "all", editingId: null };
const clearView = () => {
  generation++;
  data = null;
  invite = null;
  timers.clear();
  historyOptions.filter = "all";
  historyOptions.editingId = null;
};
function notice(message, error = false) {
  noticeNode.textContent = message;
  noticeNode.classList.toggle("error", error);
  noticeNode.hidden = !message;
}
function render() {
  const tab = safeTab(location.hash);
  navNode.hidden = !data || locked || recovery;
  context.textContent = data?.pair ? "Euer Team" : "Gemeinsam fit";
  if (recovery) {
    main.innerHTML =
      '<section class="card"><p class="eyebrow">Verbindung</p><h1>Ansicht nicht verfügbar</h1><p>Deine privaten Daten werden erst nach einer bestätigten Verbindung wieder angezeigt. Nicht bestätigte Änderungen werden nicht automatisch wiederholt.</p><div class="actions"><button type="button" class="primary" data-action="refresh">Erneut laden</button><button type="button" class="secondary" data-action="lock">Ansicht sperren</button></div></section>';
    return;
  }
  if (!data || locked) {
    main.innerHTML = auth(mode, locked);
    return;
  }
  main.innerHTML = view[tab](data, historyOptions);
  navNode.innerHTML = nav(tab);
  updateTimers();
  if (busy)
    main.querySelectorAll("button,input,textarea,select").forEach((el) => {
      el.disabled = true;
    });
}
function renderWorkoutHistory() {
  const section = main.querySelector("[data-workout-history]");
  if (section) section.innerHTML = workoutHistory(data, historyOptions);
  return section;
}
function remaining(t, now = Date.now()) {
  return Math.max(0, t.remaining - (t.started ? now - t.started : 0));
}
function timerFor(el) {
  const id = el.dataset.timerId,
    key = el.dataset.scheduled + "|" + el.dataset.minutes;
  let timer = timers.get(id);
  if (!timer || timer.key !== key) {
    timer = {
      key,
      remaining: Number(el.dataset.minutes) * 60000,
      started: null,
    };
    timers.set(id, timer);
  }
  return timer;
}
function updateTimers() {
  for (const el of main.querySelectorAll("[data-timer-id]")) {
    const timer = timerFor(el);
    const rest = remaining(timer);
    if (rest === 0) {
      timer.remaining = 0;
      timer.started = null;
    }
    const secs = Math.ceil(rest / 1000);
    el.querySelector("[data-timer-display]").textContent =
      String(Math.floor(secs / 60)).padStart(2, "0") +
      ":" +
      String(secs % 60).padStart(2, "0");
    el.querySelector('[data-action="timer-toggle"]').textContent = timer.started
      ? "Pause"
      : "Start";
  }
}
setInterval(updateTimers, 250);
function lock() {
  clearView();
  locked = true;
  recovery = false;
  saveSession(lockKey, "yes");
  mode = "login";
  authToken = null;
  render();
}
function openAccountLink() {
  const match = /^#(verify|reset)=(.*)$/.exec(location.hash);
  if (!match) return false;
  history.replaceState(
    null,
    "",
    location.pathname + location.search + "#today",
  );
  clearView();
  locked = true;
  recovery = false;
  saveSession(lockKey, "yes");
  authToken = /^[0-9a-f]{64}$/.test(match[2]) ? match[2] : null;
  mode = authToken ? match[1] : match[1] === "verify" ? "login" : "recover";
  notice(
    authToken
      ? ""
      : "Dieser Kontolink ist ungültig. Bitte fordere einen neuen an.",
    !authToken,
  );
  render();
  return true;
}
function normalize(d) {
  if (!d?.me || typeof d.me.id !== "string")
    throw new ApiError("Ungültige Kontodaten. Bitte erneut anmelden.");
  return {
    ...d,
    workouts: Array.isArray(d.workouts) ? d.workouts : [],
    weights: Array.isArray(d.weights) ? d.weights : [],
    routines: Array.isArray(d.routines) ? d.routines : [],
    dates: Array.isArray(d.dates) ? d.dates : [],
    meals: Array.isArray(d.meals) ? d.meals : [],
    checkins: Array.isArray(d.checkins) ? d.checkins : [],
    encouragements: Array.isArray(d.encouragements) ? d.encouragements : [],
  };
}
async function load({ explicit = false, renderView = true } = {}) {
  const expected = explicit ? null : (data?.me.id ?? storedActor());
  const seq = generation;
  const next = normalize(
    await request("/dashboard", {
      binding: expected
        ? { me: { id: expected }, pair: data?.pair }
        : undefined,
    }),
  );
  if (seq !== generation) return;
  if (expected && expected !== next.me.id) {
    lock();
    throw new ApiError(
      "Das Konto in diesem Browser hat sich geändert. Bitte erneut anmelden.",
      409,
    );
  }
  if (!explicit && !expected) {
    lock();
    throw new ApiError(
      "Bitte bestätige dein Konto durch eine erneute Anmeldung.",
      409,
    );
  }
  if (!explicit && renderView && data && hasFormDraft()) return;
  if (explicit) {
    saveSession(actorKey, next.me.id);
    saveSession(lockKey, "no");
    locked = false;
  }
  if (next.pair || (invite && Date.parse(invite.expiresAt) <= Date.now()))
    invite = null;
  if (data && data.pair?.id !== next.pair?.id) timers.clear();
  for (const id of timers.keys())
    if (
      !next.dates.some(
        (x) =>
          x.id === id &&
          x.status === "accepted" &&
          !x.completedBy?.includes(next.me.id),
      )
    )
      timers.delete(id);
  data = { ...next, ...(invite ? { invite } : {}) };
  recovery = false;
  if (renderView) render();
}
function fail(err) {
  notice(err.message || "Die Anfrage konnte nicht abgeschlossen werden.", true);
  if (err.status === 401) {
    lock();
    return;
  }
  if (err.status === 409 || !err.status || err.status >= 500) {
    clearView();
    recovery = true;
    render();
  }
}
async function refresh() {
  if (busy || refreshInFlight || locked) return;
  refreshInFlight = true;
  try {
    await load();
    notice("");
  } catch (err) {
    if (err.status === 401) {
      clearView();
      recovery = false;
      render();
    } else fail(err);
  } finally {
    refreshInFlight = false;
  }
}
async function mutate(
  path,
  {
    method = "POST",
    body = {},
    clear = false,
    success = "Gespeichert.",
    onSuccess,
  } = {},
) {
  if (!data || busy || locked || recovery) return;
  const binding = data;
  generation++;
  busy = true;
  notice("");
  const controls = main.querySelectorAll(
    "button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)",
  );
  controls.forEach((el) => {
    el.disabled = true;
  });
  let keepDraft = false;
  try {
    if (clear) {
      clearView();
      render();
    }
    const result = await request(path, { method, body, binding });
    if (path === "/pair/invite")
      invite = result.invite ?? {
        code: result.code,
        expiresAt: result.expiresAt,
      };
    if (path === "/account/delete") {
      lock();
      notice("Konto gelöscht.");
      return;
    }
    await load({ renderView: false });
    onSuccess?.();
    notice(success);
  } catch (err) {
    fail(err);
    if (!data && !locked && !recovery) {
      recovery = true;
      render();
    }
    keepDraft = Boolean(
      data &&
        !locked &&
        !recovery &&
        !clear &&
        controls.length &&
        main.contains(controls[0]),
    );
  } finally {
    busy = false;
    if (keepDraft) controls.forEach((el) => (el.disabled = false));
    else render();
  }
}
const fields = (el) => Object.fromEntries(new FormData(el));
main.addEventListener("submit", async (event) => {
  const el = event.target.closest("form[data-form]");
  if (!el) return;
  event.preventDefault();
  if (busy) return;
  const v = fields(el);
  const type = el.dataset.form;
  if (
    ["login", "register", "recover", "verify-email", "reset-password"].includes(
      type,
    )
  ) {
    busy = true;
    notice("");
    el.querySelectorAll("button,input").forEach((x) => {
      x.disabled = true;
    });
    try {
      if (type === "reset-password" && v.password !== v.passwordConfirmation)
        throw new ApiError("Die Passwörter stimmen nicht überein.", 400);
      const linkForm = type === "verify-email" || type === "reset-password";
      if (linkForm && !authToken)
        throw new ApiError("Bitte öffne deinen Kontolink erneut.", 400);
      const result = await request("/" + type, {
        method: "POST",
        body: linkForm ? { ...v, token: authToken } : v,
      });
      if (type === "login" && !result.verificationRequired) {
        await load({ explicit: true });
        location.hash = "#today";
        notice("Willkommen zurück.");
      } else {
        clearView();
        locked = true;
        recovery = false;
        saveSession(lockKey, "yes");
        authToken = null;
        if (type === "recover") mode = "recover-sent";
        else if (type === "verify-email" || type === "reset-password") {
          mode = "login";
          notice(
            type === "verify-email"
              ? "E-Mail bestätigt. Du kannst dich jetzt anmelden."
              : "Passwort geändert. Melde dich mit deinem neuen Passwort an.",
          );
        } else mode = "check-email";
      }
    } catch (err) {
      notice(err.message, true);
    } finally {
      busy = false;
      render();
    }
    return;
  }
  switch (type) {
    case "workout":
      return mutate("/workouts", {
        body: {
          kind: v.kind,
          minutes: Number(v.minutes),
          date: v.date,
          shared: v.shared === "on",
        },
        success: "Aktivität gespeichert!",
      });
    case "workout-edit": {
      const workout = data.workouts.find(
        (w) => w.id === historyOptions.editingId && w.ownerId === data.me.id,
      );
      if (!workout) return;
      return mutate("/workouts/" + encodeURIComponent(workout.id), {
        body: {
          kind: v.kind,
          minutes: Number(v.minutes),
          date: v.date,
          expected: {
            kind: workout.kind,
            minutes: workout.minutes,
            date: workout.date,
            shared: Boolean(workout.shared),
          },
        },
        success: "Aktivität aktualisiert.",
        onSuccess: () => (historyOptions.editingId = null),
      });
    }
    case "weight":
      return mutate("/weights", {
        body: { kg: Number(v.kg), date: v.date },
        success: "Privater Gewichtseintrag gespeichert.",
      });
    case "profile":
      return mutate("/profile", {
        body: { name: v.name },
        success: "Anzeigename gespeichert.",
      });
    case "weight-goal":
      return mutate("/weight-goal", {
        body: { kg: v.kg ? Number(v.kg) : null },
        success: v.kg
          ? "Privates Gewichtsziel gespeichert."
          : "Gewichtsziel entfernt.",
      });
    case "account-delete":
      if (confirm("Dein Konto und alle eigenen Daten unwiderruflich löschen?"))
        return mutate("/account/delete", {
          body: { password: v.password },
          clear: true,
        });
      return;
    case "join":
      return mutate("/pair/join", {
        body: { code: v.code.trim() },
        success: "Ihr seid jetzt verbunden!",
      });
    case "goal":
      return mutate("/pair/goal", {
        body: {
          goalMinutes: v.goalMinutes ? Number(v.goalMinutes) : null,
          reunionDate: v.reunionDate || null,
          goalDays: v.goalDays ? Number(v.goalDays) : null,
        },
      });
    case "journey":
      return mutate("/journey", {
        body: {
          startDay: v.startDay,
          targetMinutes: v.targetMinutes ? Number(v.targetMinutes) : null,
        },
      });
    case "personal-goal":
      return mutate("/personal-goal", {
        body: {
          minutes: v.minutes ? Number(v.minutes) : null,
          shared: v.shared === "on",
          expected: {
            minutes: data.me.personalGoalMinutes ?? null,
            shared: Boolean(data.me.personalGoalShared),
          },
        },
        success: v.minutes
          ? "Persönliches Ziel gespeichert."
          : "Persönliches Ziel entfernt.",
      });
    case "checkin":
      return mutate("/checkins", {
        body: { mood: v.mood, date: localDay() },
        success: "Check-in geteilt.",
      });
    case "encouragement":
      return mutate("/encouragements", {
        body: { text: v.text },
        success: "Ermutigung gesendet.",
      });
    case "reschedule": {
      const event = data.dates.find((x) => x.id === v.id);
      if (!event) return;
      const date = new Date(v.date);
      if (Number.isNaN(date.getTime()))
        return notice("Bitte wähle einen gültigen Termin.", true);
      return mutate("/dates/" + encodeURIComponent(event.id), {
        body: {
          action: "reschedule",
          expectedDate: event.date,
          expectedRevision: event.scheduleRevision,
          date: date.toISOString(),
          minutes: Number(v.minutes),
        },
        success: "Geänderter Termin vorgeschlagen.",
      });
    }
    case "sport-date": {
      const date = new Date(v.date);
      if (Number.isNaN(date.getTime()))
        return notice("Bitte wähle einen gültigen Termin.", true);
      return mutate("/dates", {
        body: {
          title: v.title,
          date: date.toISOString(),
          minutes: Number(v.minutes),
        },
        success: "Sport-Date vorgeschlagen.",
      });
    }
    case "meal":
      return mutate("/meals", {
        body: { title: v.title, date: v.date, notes: v.notes },
        success: "Koch-Date vorgeschlagen.",
      });
  }
});
main.addEventListener("click", async (event) => {
  const target = event.target.closest("button[data-action]");
  if (!target || busy) return;
  const action = target.dataset.action,
    id = target.dataset.id;
  if (["login-mode", "signup-mode", "recover-mode"].includes(action)) {
    mode = action.split("-")[0];
    authToken = null;
    notice("");
    render();
    return;
  }
  if (action === "refresh") return refresh();
  if (action === "lock") {
    lock();
    notice("Ansicht lokal gesperrt. Du kannst dich erneut anmelden.");
    return;
  }
  if (action === "logout") {
    const binding = data;
    busy = true;
    lock();
    main.querySelectorAll("button,input").forEach((x) => {
      x.disabled = true;
    });
    try {
      await request("/logout", { method: "POST", body: {}, binding });
      notice("Abgemeldet.");
    } catch (err) {
      notice(
        "Ansicht gesperrt, aber serverseitige Abmeldung konnte nicht bestätigt werden.",
        true,
      );
    } finally {
      busy = false;
      render();
    }
    return;
  }
  if (!data) return;
  if (action === "high-five" && data.pair)
    return mutate("/encouragements", {
      body: { text: highFiveText },
      success: "High Five gesendet! 🙌",
    });
  if (action === "edit-workout") {
    if (!data.workouts.some((w) => w.id === id && w.ownerId === data.me.id))
      return;
    notice("");
    historyOptions.editingId = id;
    renderWorkoutHistory()
      ?.querySelector('form[data-form="workout-edit"] select')
      ?.focus();
    return;
  }
  if (action === "cancel-workout-edit") {
    const editingId = historyOptions.editingId;
    historyOptions.editingId = null;
    notice("");
    const section = renderWorkoutHistory();
    Array.from(section?.querySelectorAll('[data-action="edit-workout"]') ?? [])
      .find((el) => el.dataset.id === editingId)
      ?.focus();
    return;
  }
  if (action === "timer-toggle" || action === "timer-reset") {
    const el = target.closest("[data-timer-id]");
    if (!el) return;
    const timer = timerFor(el);
    if (action === "timer-reset") {
      timer.remaining = Number(el.dataset.minutes) * 60000;
      timer.started = null;
    } else if (timer.started) {
      timer.remaining = remaining(timer);
      timer.started = null;
    } else if (timer.remaining > 0) timer.started = Date.now();
    updateTimers();
    return;
  }
  if (action.startsWith("routine-")) {
    const day = localDay();
    const entry = data.routines.find(
      (x) => x.ownerId === data.me.id && x.kind === id && x.date === day,
    );
    const checked = action === "routine-toggle" ? !entry?.checked : true;
    const shared =
      checked &&
      (action === "routine-share" ||
        (action !== "routine-unshare" &&
          action !== "routine-toggle" &&
          Boolean(entry?.shared)));
    return mutate("/routines", {
      body: { kind: id, date: day, checked, shared },
    });
  }
  if (
    action === "disconnect" &&
    confirm(
      "Verbindung wirklich trennen? Gemeinsame Daten sind danach nicht mehr sichtbar.",
    )
  )
    return mutate("/pair/disconnect", {
      clear: true,
      success: "Verbindung getrennt.",
    });
  if (action === "share-workout" || action === "unshare-workout")
    return mutate("/workouts/" + encodeURIComponent(id), {
      body: { shared: action === "share-workout" },
    });
  if (action === "invite")
    return mutate("/pair/invite", { success: "Einladungscode erstellt." });
  if (
    action === "delete-workout" &&
    confirm("Diesen Aktivitätseintrag löschen?")
  )
    return mutate("/workouts/" + encodeURIComponent(id), {
      method: "DELETE",
      body: undefined,
    });
  if (
    action === "delete-weight" &&
    confirm("Diesen privaten Gewichtseintrag löschen?")
  )
    return mutate("/weights/" + encodeURIComponent(id), {
      method: "DELETE",
      body: undefined,
    });
  if (action === "sport-template") {
    const template = {
      walk: ["Telefon-Spaziergang", 20],
      mobility: ["Mobility zusammen", 10],
      parallel: ["Parallel-Workout", 30],
      dance: ["Tanzen", 10],
    }[id];
    const form = main.querySelector('form[data-form="sport-date"]');
    if (template && form) {
      form.elements.title.value = template[0];
      form.elements.minutes.value = template[1];
      form.elements.date.focus();
    }
    return;
  }
  if (action === "date-calendar") {
    const event = data.dates.find((x) => x.id === id);
    const binding = data;
    const seq = generation;
    if (!event) return;
    busy = true;
    try {
      const verified = normalize(await request("/dashboard", { binding }));
      const current = verified.dates.find((x) => x.id === id);
      if (
        seq !== generation ||
        !data ||
        verified.me.id !== binding.me.id ||
        verified.pair?.id !== binding.pair?.id ||
        !current ||
        current.scheduleRevision !== event.scheduleRevision ||
        current.status !== "accepted" ||
        Date.parse(current.date) <= Date.now()
      )
        throw new ApiError("Termin verändert oder nicht mehr verfügbar.", 409);
      const url = URL.createObjectURL(
        new Blob([calendarEvent(current)], {
          type: "text/calendar;charset=utf-8",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "ZWEI-Sport-Date.ics";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      notice("Kalenderdatei heruntergeladen.");
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
    return;
  }
  if (action.startsWith("date-")) {
    if (action === "date-cancel" && !confirm("Sport-Date wirklich absagen?"))
      return;
    const event = data.dates.find((x) => x.id === id);
    if (!event) return;
    return mutate("/dates/" + encodeURIComponent(id), {
      body: {
        action: action.slice(5),
        expectedDate: event.date,
        expectedRevision: event.scheduleRevision,
      },
    });
  }
  if (action === "meal-delete") {
    if (confirm("Diesen Koch-Date-Plan für euch beide löschen?"))
      return mutate("/meals/" + encodeURIComponent(id), {
        method: "DELETE",
        body: undefined,
      });
    return;
  }
  if (action.startsWith("meal-")) {
    const meal = data.meals.find((x) => x.id === id);
    if (!meal) return;
    return mutate("/meals/" + encodeURIComponent(id), {
      body: { state: action.slice(5), expectedRevision: meal.revision },
    });
  }
  if (action === "export") {
    busy = true;
    const source = data;
    try {
      const result = await request("/export", { binding: source });
      if (
        !data ||
        data.me.id !== source.me.id ||
        data.pair?.id !== source.pair?.id
      )
        throw new ApiError("Kontokontext geändert.", 409);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(result, null, 2)], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "ZWEI-meine-daten.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      notice("Eigene Kontodaten exportiert.");
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }
});
main.addEventListener("change", (event) => {
  if (!event.target.matches("[data-workout-filter]") || busy || !data) return;
  historyOptions.filter = event.target.value;
  renderWorkoutHistory()?.querySelector("[data-workout-filter]")?.focus();
});
window.addEventListener("hashchange", () => {
  if (openAccountLink()) return;
  historyOptions.editingId = null;
  render();
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});
window.addEventListener("offline", () => {
  if (data) {
    clearView();
    recovery = true;
    notice("Verbindung unterbrochen. Private Ansicht ausgeblendet.", true);
    render();
  }
});
function hasFormDraft() {
  return Boolean(
    historyOptions.editingId ||
      main.querySelector("input:focus,select:focus,textarea:focus") ||
      Array.from(main.querySelectorAll("input,textarea,select")).some((el) =>
        el.type === "checkbox"
          ? el.checked !== el.defaultChecked
          : el.tagName === "SELECT"
            ? el.selectedIndex !==
              Math.max(
                0,
                Array.from(el.options).findIndex((o) => o.defaultSelected),
              )
            : el.value !== el.defaultValue,
      ),
  );
}
document.addEventListener("visibilitychange", () => {
  if (
    document.visibilityState === "visible" &&
    data &&
    !busy &&
    !hasFormDraft()
  )
    refresh();
});
// Refresh unobtrusively only when no form has a draft, keeping partner changes current.
setInterval(() => {
  if (data && !busy && !document.hidden && !hasFormDraft()) refresh();
}, 45000);
if (openAccountLink()) {
  // The token stays in memory only, and the previous account view is locked.
} else if (readSession(lockKey) === "yes") {
  locked = true;
  render();
} else if (storedActor()) refresh();
else {
  render();
}
if ("serviceWorker" in navigator && location.protocol === "https:")
  navigator.serviceWorker.register("/sw.js").catch(() => {});
