// Detects when the server delivers a newer app than the one that is running.
// An installed app can stay in memory for days, so it never reloads on its own.
export const runningVersion = () => {
  const version = document.querySelector('meta[name="zwei-version"]')?.content;
  return /^[0-9a-f]{12}$/.test(version ?? "") ? version : null;
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createUpdateWatch({
  running,
  readVersion,
  onChange = () => {},
  retryDelay = 800,
}) {
  const state = { running, status: "unknown", dismissed: false };
  let inFlight = null;
  const set = (changes) => {
    Object.assign(state, changes);
    onChange(state);
  };
  async function read() {
    try {
      return await readVersion();
    } catch {
      // iOS often drops the first request after the app returns from the background.
      await wait(retryDelay);
      return readVersion();
    }
  }
  async function compare() {
    let latest;
    try {
      latest = await read();
    } catch {
      // A failed check never hides an update that was already found.
      if (state.status !== "available") set({ status: "failed" });
      return false;
    }
    if (typeof latest === "string" && running)
      set({ status: latest === running ? "current" : "available" });
    else set({ status: "unknown" });
    return true;
  }
  return {
    state,
    // Resolves to whether the server could be reached.
    check() {
      inFlight ??= compare().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
    dismiss: () => set({ dismissed: true }),
    remind: () => set({ dismissed: false }),
  };
}
