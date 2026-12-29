import { escape as e } from "./domain.mjs";
import { exercises, isExercise, unitOf, weightLabel } from "./exercises.mjs";
import { figure } from "./figure.mjs";
import { randomId } from "./recorder.mjs";
import { formatDuration } from "./track.mjs";
import {
  adjust,
  feels,
  isTrainingDay,
  isTrainingPlan,
  nextTime,
  replaceItem,
  restSeconds,
} from "./training.mjs";
import { setsLabel, setupText } from "./training-view.mjs";

export const trainerKey = "zwei-training-v1";
const readySeconds = 5;

const wholeNumbers = (list) =>
  Array.isArray(list) && list.every((n) => Number.isInteger(n) && n >= 0);
// A workout that was interrupted, if it belongs to this account and is complete.
export function parseWorkout(text, actorId) {
  try {
    const w = JSON.parse(text);
    const valid =
      w.actorId === actorId &&
      /^[0-9a-f]{32}$/.test(w.id) &&
      Number.isFinite(w.startedAt) &&
      isTrainingDay(w.day) &&
      isTrainingPlan(w.plan) &&
      Array.isArray(w.sessions) &&
      Number.isInteger(w.index) &&
      w.index >= -1 &&
      w.index <= w.items.length &&
      w.items.length > 0 &&
      w.items.every(
        ({ exercise, sets, done }) =>
          isExercise(exercise) &&
          wholeNumbers(sets) &&
          sets.length > 0 &&
          wholeNumbers(done) &&
          done.length <= sets.length,
      );
    return valid ? w : null;
  } catch {
    return null;
  }
}
// What gets saved: every exercise with at least one finished set.
export const finishedEntries = ({ items }) =>
  items
    .filter(({ done }) => done.length)
    .map(({ exercise, sets, goal = sets, done, feel, kg }) => ({
      exercise,
      reps: done,
      target: goal.slice(0, done.length),
      feel: feel ?? "right",
      ...(kg ? { kg } : {}),
    }));

// The workout screen covers the app like the recording screen. The workout is kept on
// this device until it is saved or discarded, so a call or a lost connection is no loss.
export function createTrainer({ root, app, save, exclude }) {
  let workout = null,
    // Runs a rest, or the parts of a held set. Not kept, so it ends with the app.
    timer = null,
    wakeLock = null,
    sound = null,
    message = "",
    saving = false,
    visible = false;

  const item = () => workout.items[workout.index];
  const finished = () => workout.index >= workout.items.length;
  const store = () => {
    try {
      if (workout) localStorage.setItem(trainerKey, JSON.stringify(workout));
      else localStorage.removeItem(trainerKey);
    } catch {
      message =
        "This device cannot keep a backup. Do not close ZWEI before saving.";
    }
  };
  async function keepAwake() {
    if (!workout || !visible || finished() || document.hidden) return;
    if (wakeLock && !wakeLock.released) return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
    } catch {
      // The workout also works when the screen turns off.
    }
  }
  function release() {
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  }
  // Held exercises are done without looking at the screen.
  function beep(pitch = 660) {
    navigator.vibrate?.(200);
    try {
      sound ??= new AudioContext();
      const tone = sound.createOscillator();
      const volume = sound.createGain();
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.2, sound.currentTime);
      volume.gain.exponentialRampToValueAtTime(0.001, sound.currentTime + 0.35);
      tone.connect(volume).connect(sound.destination);
      tone.start();
      tone.stop(sound.currentTime + 0.35);
    } catch {
      // The countdown on the screen is enough.
    }
  }
  const run = (phase, seconds, side = 1) =>
    (timer = { phase, side, seconds, until: Date.now() + seconds * 1000 });
  const left = () => Math.max(0, Math.ceil((timer.until - Date.now()) / 1000));

  const complete = () => item().done.length >= item().sets.length;
  function finishSet(reps) {
    const x = item();
    if (reps < target()) x.feel = "hard";
    x.done.push(reps);
    timer = null;
    // After the last exercise there is nothing left to rest for.
    if (complete() && workout.index === workout.items.length - 1)
      goTo(workout.index + 1);
    else run("rest", restSeconds(x.exercise));
  }
  function endRest() {
    timer = null;
    if (complete()) goTo(workout.index + 1);
  }
  function tick() {
    if (!workout || root.hidden || finished()) return;
    if (timer && left() === 0) {
      const { phase, side } = timer;
      const x = exercises[item().exercise];
      if (phase === "rest") endRest();
      else if (phase === "ready") run("hold", target(), side);
      else if (x.side && side === 1) run("ready", readySeconds, 2);
      else finishSet(target());
      beep(phase === "hold" ? 880 : 660);
      store();
      return render(true);
    }
    const node = root.querySelector("[data-live=time]");
    if (node && timer) node.textContent = formatDuration(left()).slice(-5);
  }
  const target = () => item().sets[item().done.length];

  const button = (label, action, cls = "secondary", extra = "") =>
    `<button type="button" class="${cls}" data-trainer="${action}"${extra}>${label}</button>`;
  const countdown = (label) =>
    `<p class="trainer-label" role="status">${label}</p><div class="recorder-time" data-live="time" aria-hidden="true">${formatDuration(left()).slice(-5)}</div>`;
  // What is planned is up to ZWEI. The only input is how it feels.
  const feedback = (question, options) =>
    `<div class="trainer-feedback"><p>${question}</p><div>${options
      .map(([value, label]) =>
        button(
          label,
          "feedback",
          "secondary",
          ` data-value="${value}" aria-pressed="${value === item().feel}"`,
        ),
      )
      .join("")}</div></div>`;
  const load = ({ exercise, kg }) =>
    kg ? ` · ${weightLabel(exercise, kg)}` : "";
  function warmUp() {
    if (workout.plan.place === "gym")
      return `<h1 tabindex="-1">Warm up</h1>${figure("march")}<p>Take five minutes on a bike, rower or treadmill. Before your first exercise with weights, do one easy set with half the weight.</p><div class="recorder-controls single">${button("I'm warm", "next", "primary")}</div>`;
    return `<h1 tabindex="-1">Warm up</h1>${figure("march")}<p>March for about two minutes. Then circle your arms and shoulders a few times.</p><div class="recorder-controls single">${button("I'm warm", "next", "primary")}</div>`;
  }
  function doing() {
    const { exercise, sets, done, why, first } = item();
    const x = exercises[exercise];
    const { items, index, plan } = workout;
    const unit = unitOf(x);
    const title = `<h1 tabindex="-1">${e(x.name)}</h1>`;
    const tooMany = x.hold ? "Too long" : "Too many reps";
    if (timer?.phase === "rest") {
      const following = complete() ? items[index + 1] : null;
      return `${title}${countdown("Rest")}<p>Next: ${
        following
          ? `${e(exercises[following.exercise].name)}, ${e(setsLabel(following.exercise, following.sets) + load(following))}`
          : `set ${done.length + 1} of ${sets.length}, ${target()} ${unit}${e(load(item()))}`
      }</p>${
        following
          ? feedback("How was this exercise?", Object.entries(feels))
          : feedback("How was that set?", [
              ["easy", feels.easy],
              ["reps", tooMany],
              ["hard", feels.hard],
            ])
      }<div class="recorder-controls">${button("15 s more", "longer")}${button("Skip rest", "skip-rest", "primary")}</div>`;
    }
    const picture = figure(exercise);
    if (timer)
      return `${title}${picture}${countdown(
        timer.phase === "ready"
          ? timer.side === 2
            ? "Switch sides"
            : "Get ready"
          : `Hold${x.side ? (timer.side === 2 ? " · second side" : " · first side") : ""}`,
      )}<div class="recorder-controls single">${button("Stop", "stop-hold")}</div>`;
    return `${title}${picture}<p>${e(x.how)}</p>${first && !done.length ? setupText(x) : ""}<p class="trainer-label">Set ${done.length + 1} of ${sets.length}</p><p class="trainer-goal"><span class="recorder-time">${target()}</span> <span>${unit}${e(load(item()))}</span></p><div class="recorder-controls single">${x.hold ? button("Start timer", "hold", "primary") : button("Set done", "done", "primary")}</div>${feedback(
      "Does it not fit? ZWEI changes the sets that are left.",
      [
        ["easy", feels.easy],
        ["reps", tooMany],
        ["hard", feels.hard],
      ],
    )}${
      x.gym && x.plus
        ? `<label class="trainer-weight">Used another weight? Enter it in kg<input type="number" data-weight min="0.5" max="500" step="0.5" inputmode="decimal" value="${e(item().kg ?? "")}"></label>`
        : ""
    }${done.length ? "" : `<p class="note">${e(why)}</p>`}<div class="actions">${done.length || plan.place !== "gym" ? "" : button(x.gym ? "Machine taken?" : "Other exercise", "taken")}${button("Skip exercise", "next")}${button("Never plan this exercise", "exclude")}</div>`;
  }
  const nextList = () =>
    nextTime(workout.plan, finishedEntries(workout), workout.sessions)
      .map(
        (x) =>
          `<li><strong>${e(exercises[x.exercise].name)}</strong> · ${e(setsLabel(x.exercise, x.sets) + load(x))}<p class="small">${e(x.why)}</p></li>`,
      )
      .join("");
  const ratings = () =>
    workout.items
      .map(({ exercise, done, feel = "right" }, i) =>
        done.length
          ? `<fieldset class="kinds"><legend>${e(exercises[exercise].name)} <span class="small">${e(setsLabel(exercise, done))}</span></legend>${Object.entries(
              feels,
            )
              .map(
                ([value, label]) =>
                  `<label class="kind"><input type="radio" name="feel-${i}" data-feel="${i}" value="${value}"${value === feel ? " checked" : ""}><span>${label}</span></label>`,
              )
              .join("")}</fieldset>`
          : "",
      )
      .join("");
  function summary() {
    const entries = finishedEntries(workout);
    const sets = entries.reduce((sum, { reps }) => sum + reps.length, 0);
    return `<h1 tabindex="-1">${entries.length ? "Well done!" : "Workout ended"}</h1><p class="recorder-status" role="status" data-live="status">${e(message)}</p>${
      entries.length
        ? `<p>${entries.length} exercise${entries.length === 1 ? "" : "s"}, ${sets} set${sets === 1 ? "" : "s"}.</p><form class="form" data-trainer-form><h2>How was it?</h2><p class="field-hint">ZWEI plans your next workout with it.</p>${ratings()}<label>Duration in minutes<input name="minutes" type="number" required min="1" max="1440" inputmode="numeric" value="${e(workout.minutes)}"></label>${
            workout.partner
              ? `<label class="check"><input type="checkbox" name="shared"${workout.shared ? " checked" : ""}><span>Share with ${e(workout.partner)}<br><span class="field-hint">Shares type, time and note. Your exercises stay private.</span></span></label>`
              : ""
          }<label>Note (optional)<textarea name="note" maxlength="280">${e(workout.note ?? "")}</textarea></label><button class="primary full" type="submit">Save workout</button></form><h2>Next time</h2><ul class="list" data-live="next">${nextList()}</ul>`
        : "<p>No set was finished, so there is nothing to save.</p>"
    }<div class="actions">${button("Discard", "discard", "danger")}</div>`;
  }
  function render(focus = false) {
    const shown = Boolean(workout && visible);
    // Nothing changes for the app or the recording screen while there is no workout.
    if (shown || !root.hidden) {
      root.hidden = !shown;
      app.inert = shown;
      document.documentElement.classList.toggle("is-recording", shown);
    }
    if (!shown) return root.replaceChildren();
    const { index, items, title } = workout;
    const step = Math.min(index + 1, items.length);
    root.innerHTML = `<div class="recorder-content trainer">${
      finished()
        ? summary()
        : `<div class="trainer-top"><p class="recorder-status">${e(title)}${index < 0 ? "" : ` · ${step} of ${items.length}`}</p>${button("End", "end")}</div><div class="progress" aria-hidden="true"><span style="width:${Math.round((Math.max(0, index) / items.length) * 100)}%"></span></div>${message ? `<p class="recorder-status" role="status">${e(message)}</p>` : ""}${index < 0 ? warmUp() : doing()}`
    }</div>`;
    if (focus) {
      root.scrollTo?.(0, 0);
      root.querySelector("h1").focus({ preventScroll: true });
    }
  }
  function clear() {
    release();
    workout = timer = null;
    message = "";
    store();
    render();
  }
  function goTo(index) {
    workout.index = index;
    timer = null;
    if (!finished()) return;
    release();
    workout.minutes = Math.max(
      1,
      Math.min(1440, Math.round((Date.now() - workout.startedAt) / 60000)),
    );
  }
  const actions = {
    next: () => goTo(workout.index + 1),
    end: () => goTo(workout.items.length),
    done: () => finishSet(target()),
    hold: () => run("ready", readySeconds),
    "stop-hold"() {
      const { phase, side, seconds } = timer;
      const held = phase === "hold" ? seconds - left() : 0;
      // The shorter side counts. Stopping before the start is no set.
      if (side === 1 && held === 0) timer = null;
      else finishSet(held);
    },
    "skip-rest": endRest,
    longer: () => (timer.until += 15000),
    feedback(value) {
      const { plan, items, index } = workout;
      if (complete()) return (item().feel = value);
      const changed = adjust(plan, item(), value);
      items.splice(index, 1, ...changed.items);
      message = changed.message;
      // A new version starts after the finished sets of the old one.
      if (complete()) workout.index = index + 1;
    },
    taken: () => replace("There is no other exercise for this. Skip it."),
    exclude() {
      const { plan, index } = workout;
      const { exercise, done } = item();
      const { name } = exercises[exercise];
      plan.excluded = [...(plan.excluded ?? []), exercise];
      workout.excluded = [...(workout.excluded ?? []), exercise];
      if (done.length) {
        item().goal ??= item().sets;
        item().sets = item().sets.slice(0, done.length);
        goTo(index + 1);
      } else if (!replace()) goTo(index + 1);
      message = `${name} will not be planned again.`;
    },
  };
  function replace(otherwise = "") {
    const { plan, sessions, items, index } = workout;
    const other = replaceItem(plan, sessions, items, index);
    if (other) items[index] = { ...other, done: [] };
    else message = otherwise;
    return other;
  }

  root.addEventListener("click", (event) => {
    const control = event.target.closest("[data-trainer]");
    if (!control || !workout || saving) return;
    const action = control.dataset.trainer;
    message = "";
    if (action === "discard") {
      if (
        !finishedEntries(workout).length ||
        confirm("Discard this workout? It cannot be restored.")
      ) {
        const { excluded } = workout;
        clear();
        if (excluded) exclude(excluded);
      }
      return;
    }
    if (action === "end" && !confirm("End this workout now?")) return;
    // Sound is only allowed after a tap.
    if (action === "hold") {
      try {
        sound ??= new AudioContext();
        sound.resume?.();
      } catch {
        // Without sound the countdown is still visible.
      }
    }
    const small = action === "longer";
    actions[action](control.dataset.value);
    store();
    render(!small);
    if (small)
      root
        .querySelector(`[data-trainer="${action}"]`)
        ?.focus({ preventScroll: true });
  });
  root.addEventListener("input", ({ target: input }) => {
    if (!workout || !input.matches("[data-weight]")) return;
    const kg = Number(input.value);
    if (kg >= 0.5 && kg <= 500) item().kg = kg;
    else delete item().kg;
    store();
  });
  root.addEventListener("change", ({ target: input }) => {
    if (!workout || saving || !input.matches("[data-feel]")) return;
    workout.items[input.dataset.feel].feel = input.value;
    store();
    root.querySelector("[data-live=next]").innerHTML = nextList();
  });
  root.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (saving || !workout || !finished()) return;
    const values = new FormData(event.target);
    const current = workout;
    const shared = values.get("shared") === "on";
    Object.assign(current, {
      minutes: Number(values.get("minutes")),
      note: values.get("note"),
      shared,
    });
    store();
    saving = true;
    message = "Saving your workout …";
    root.querySelector("[data-live=status]").textContent = message;
    for (const el of root.querySelectorAll("button,input,textarea"))
      el.disabled = true;
    const problem = await save({
      id: current.id,
      kind: "Strength training",
      minutes: current.minutes,
      shared,
      note: current.note,
      startedAt: current.startedAt,
      dateId: current.dateId,
      training: {
        day: current.day,
        entries: finishedEntries(current),
        excluded: current.excluded ?? [],
      },
    });
    saving = false;
    if (!workout) return;
    if (!problem) return clear();
    message = problem;
    render(true);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    keepAwake();
    tick();
  });
  setInterval(tick, 250);

  return {
    active: () => Boolean(workout),
    start({ actorId, partner = null, plan, sessions, planned, dateId }) {
      if (workout) return;
      workout = {
        id: randomId(),
        actorId,
        partner,
        // A date with the partner is completed by the workout, and usually shared.
        ...(dateId ? { dateId, shared: true } : {}),
        plan: { ...plan },
        // Enough to tell what comes next time.
        sessions: sessions.slice(0, 12),
        startedAt: Date.now(),
        day: planned.day,
        title: planned.title,
        index: -1,
        items: planned.items.map((x) => ({ ...x, done: [] })),
      };
      visible = true;
      store();
      keepAwake();
      render(true);
    },
    // Called whenever the signed-in account is known or the view gets locked.
    sync(actorId, savedIds = null) {
      if (!actorId) {
        if (visible) {
          visible = false;
          timer = null;
          release();
          render();
        }
        return;
      }
      if (workout && workout.actorId !== actorId) clear();
      if (!workout) {
        let stored = null;
        try {
          stored = localStorage.getItem(trainerKey);
        } catch {
          // Without storage there is nothing to continue.
        }
        workout = parseWorkout(stored, actorId);
        // The rest after the last set ended with the app.
        if (workout?.index >= 0 && !finished() && complete())
          goTo(workout.index + 1);
        // A workout of another account must not stay on a shared device.
        if (!workout && stored) store();
      }
      if (!workout) return;
      if (savedIds?.has(workout.id) && !saving) return clear();
      if (visible) return;
      visible = true;
      keepAwake();
      render();
    },
    forget: clear,
  };
}
