import { escape } from "./domain.mjs";
import { showsRoute } from "./gpx.mjs";
import { drawMap } from "./map.mjs";
import { togetherChoice } from "./together.mjs";
import {
  activeTime,
  addPosition,
  finishedTrack,
  formatDuration,
  formatKm,
  newRecording,
  pace,
  parseRecording,
  pause,
  recordingKinds,
  resume,
  usesLocation,
} from "./track.mjs";

export const recordingKey = "zwei-recording-v1";
export const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

// The recording screen lives outside the regular views, so a lost connection or a
// refresh never interrupts it. The current recording is kept on this device until it
// is saved or discarded, because iPhones may close a web app at any time.
export function createRecorder({ root, app, save }) {
  let recording = null,
    watch = null,
    wakeLock = null,
    signal = "",
    message = "",
    saving = false,
    visible = false;

  const store = () => {
    try {
      if (recording)
        localStorage.setItem(recordingKey, JSON.stringify(recording));
      else localStorage.removeItem(recordingKey);
    } catch {
      message =
        "This device cannot keep a backup. Do not close ZWEI before saving.";
    }
  };
  async function keepAwake() {
    if (
      recording?.status !== "recording" ||
      document.hidden ||
      (wakeLock && !wakeLock.released)
    )
      return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      if (recording?.status !== "recording") releaseSensors();
    } catch {
      // The hint on the screen already asks to keep it on.
    }
  }
  function releaseSensors() {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  }
  function useSensors() {
    keepAwake();
    if (watch !== null || !usesLocation(recording.kind)) return;
    if (!navigator.geolocation) {
      signal = "Location is not available on this device. Time is recorded.";
      return;
    }
    signal = "Searching for GPS …";
    watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        if (recording?.status !== "recording") return;
        signal =
          coords.accuracy > 40 ? "Weak GPS signal. Time is recorded." : "";
        const added = addPosition(recording, {
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: coords.accuracy,
          time: timestamp,
        });
        if (added) {
          store();
          showMap();
        }
        tick();
      },
      (error) => {
        signal =
          error.code === 1
            ? "Location access is off, so only time is recorded. Allow location for ZWEI in your device settings to record distance."
            : "No GPS signal right now. Time is recorded.";
        tick();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
    );
  }

  const stat = (name, label) =>
    `<div><div class="value" data-live="${name}">–</div><div class="small" data-live="${name}-label">${label}</div></div>`;
  function render() {
    const shown = Boolean(recording && visible);
    root.hidden = !shown;
    app.inert = shown;
    document.documentElement.classList.toggle("is-recording", shown);
    if (!shown) {
      root.replaceChildren();
      return;
    }
    const { status, kind, imported } = recording,
      located = showsRoute(recording),
      finished = status === "finished",
      partner = recording.partner;
    root.innerHTML = `<div class="recorder-content">
      <h1 tabindex="-1">${finished ? "Save activity" : escape(kind)}</h1>
      <p class="recorder-status" role="status" data-live="status"></p>
      <div class="recorder-time" data-live="time"></div>
      ${located ? `<div class="recorder-stats">${stat("km", "km")}${stat("pace", "/km")}</div><div class="map" data-live-map></div>` : ""}
      ${
        finished
          ? `<form class="form" data-recorder-form><label>Activity<select name="kind">${recordingKinds.map((option) => `<option${option === kind ? " selected" : ""}>${escape(option)}</option>`).join("")}</select></label>${partner ? `<label class="check"><input type="checkbox" name="shared"${recording.shared ? " checked" : ""}><span>Share with ${escape(partner)}<br><span class="field-hint">Shares type, time, distance and note. The map stays private.</span></span></label>${togetherChoice(partner, recording.together)}` : ""}<label>Note (optional)<textarea name="note" maxlength="280" placeholder="Rainy, but worth it">${escape(recording.note ?? "")}</textarea></label><button class="primary full" type="submit">Save activity</button></form><div class="actions">${imported ? "" : '<button type="button" class="secondary" data-recorder="resume">Continue</button>'}<button type="button" class="danger" data-recorder="discard">Discard</button></div>`
          : `<div class="recorder-controls"><button type="button" class="secondary" data-recorder="${status === "paused" ? "resume" : "pause"}">${status === "paused" ? "Resume" : "Pause"}</button><button type="button" class="primary" data-recorder="finish">Finish</button></div><p class="note">Keep ZWEI open and the screen on. ${located ? "Distance is not recorded while the screen is locked." : ""}</p>`
      }
    </div>`;
    tick();
    showMap();
  }
  const set = (name, value) => {
    const node = root.querySelector(`[data-live="${name}"]`);
    if (node && node.textContent !== value) node.textContent = value;
  };
  function tick() {
    if (!recording || root.hidden) return;
    const seconds = activeTime(recording) / 1000,
      speed = pace(recording.kind, recording.meters, seconds);
    set("time", formatDuration(seconds));
    set("km", formatKm(recording.meters));
    set("pace", speed?.value ?? "–");
    set(
      "pace-label",
      speed?.unit ?? (recording.kind === "Cycling" ? "km/h" : "/km"),
    );
    set(
      "status",
      message ||
        (recording.status === "recording"
          ? signal || "Recording"
          : recording.status === "paused"
            ? "Paused"
            : "Check the details and save."),
    );
  }
  function showMap() {
    const el = root.querySelector("[data-live-map]");
    if (!el || document.hidden) return;
    const last = recording.segments.flat().at(-1);
    el.classList.toggle("map-empty", !last);
    if (last)
      drawMap(el, recording.segments, {
        center: recording.status === "finished" ? null : last,
        label: "Your recorded route",
      });
    else
      el.textContent =
        recording.status === "finished"
          ? "No route was recorded."
          : "The map appears with the first GPS position.";
  }
  function clear() {
    releaseSensors();
    recording = null;
    signal = message = "";
    store();
    render();
  }

  root.addEventListener("click", (event) => {
    const action = event.target.closest("[data-recorder]")?.dataset.recorder;
    if (!action || !recording || saving) return;
    message = "";
    if (action === "pause") pause(recording);
    if (action === "finish") pause(recording, Date.now(), "finished");
    if (action === "resume") resume(recording);
    if (action === "discard") {
      if (
        confirm(
          recording.imported
            ? "Discard this import? You can choose the file again."
            : "Discard this recording? It cannot be restored.",
        )
      )
        clear();
      return;
    }
    if (recording.status === "recording") useSensors();
    else releaseSensors();
    store();
    render();
    root.querySelector("h1").focus({ preventScroll: true });
  });
  root.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (saving || recording?.status !== "finished") return;
    const values = new FormData(event.target);
    const current = recording;
    saving = true;
    message = "Saving your activity …";
    tick();
    for (const el of root.querySelectorAll("button,input,select,textarea"))
      el.disabled = true;
    const kind = values.get("kind");
    const [shared, together] = ["shared", "together"].map(
      (name) => values.get(name) === "on",
    );
    const { minutes, track } = finishedTrack(current);
    const problem = await save({
      id: current.id,
      kind,
      minutes,
      shared: shared || together,
      together,
      track,
      note: values.get("note"),
      dateId: current.dateId,
      startedAt: current.startedAt,
      imported: current.imported,
    });
    saving = false;
    if (!recording) return;
    if (!problem) return clear();
    message = problem;
    recording.kind = kind;
    recording.shared = shared;
    recording.together = together;
    recording.note = values.get("note");
    store();
    render();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (recording) store();
      return;
    }
    keepAwake();
    if (recording) showMap();
    tick();
  });
  setInterval(tick, 500);

  return {
    active: () => Boolean(recording),
    // The partner's name is kept with the recording, so it can be finished offline.
    start({ actorId, kind, partner = null, dateId }) {
      if (recording || !recordingKinds.includes(kind)) return;
      recording = {
        ...newRecording({ id: randomId(), actorId, kind }),
        partner,
        dateId,
      };
      visible = true;
      store();
      useSensors();
      render();
      root.querySelector("h1").focus({ preventScroll: true });
    },
    // Shows an activity from a file for review. It is saved like a recording.
    review(imported, partner = null) {
      if (recording) return;
      recording = { ...imported, partner };
      visible = true;
      store();
      render();
      root.querySelector("h1").focus({ preventScroll: true });
    },
    // Called whenever the signed-in account is known or the view gets locked.
    sync(actorId, savedIds = null, partner = null) {
      if (!actorId) {
        if (visible) {
          visible = false;
          render();
        }
        return;
      }
      if (recording && recording.actorId !== actorId) clear();
      if (!recording) {
        let stored = null;
        try {
          stored = localStorage.getItem(recordingKey);
        } catch {
          // Without storage there is nothing to continue.
        }
        recording = parseRecording(stored, actorId);
        // A recording of another account must not stay on a shared device.
        if (!recording && stored) store();
      }
      if (!recording) return;
      // A recording started offline learns the partner once ZWEI is reachable.
      recording.partner ??= partner;
      if (savedIds?.has(recording.id) && !saving) return clear();
      if (visible) return;
      visible = true;
      if (recording.status === "recording") useSensors();
      render();
    },
    forget: clear,
  };
}
