// Notifications on this device. The browser keeps the subscription, the server only
// learns its address. Which account uses it is remembered on the device, so that a new
// sign-in can continue without asking again, and nobody else inherits it.
const ownerKey = "zwei-push-v1";
const hintKey = "zwei-push-hint-v1";
const stored = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Without storage, notifications have to be turned on again after signing in.
  }
};
const base64url = (buffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

export function createPushDevice({ request }) {
  const supported =
    globalThis.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in globalThis &&
    "Notification" in globalThis;
  // The account this page has already registered with the server.
  let registered = null;
  const worker = () =>
    Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("ZWEI is not ready yet. Try again.")),
          10000,
        ),
      ),
    ]);
  async function register(data) {
    const { pushManager } = await worker();
    let subscription = await pushManager.getSubscription();
    const key = subscription?.options?.applicationServerKey;
    // The server has a new key, so the previous subscription is of no use.
    if (key && base64url(key) !== data.push.publicKey) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: data.push.publicKey,
    });
    const { endpoint, keys } = subscription.toJSON();
    await request("/push/subscribe", {
      method: "POST",
      body: { endpoint, keys },
      binding: data,
    });
    remember(ownerKey, data.me.id);
    registered = data.me.id;
  }
  async function drop() {
    registered = null;
    remember(ownerKey, null);
    if (!supported) return null;
    const { pushManager } = await worker();
    const subscription = await pushManager.getSubscription();
    await subscription?.unsubscribe();
    return subscription?.endpoint ?? null;
  }
  return {
    // "unsupported", "blocked", "on" or "off" for the given account.
    state(accountId) {
      if (!supported) return "unsupported";
      if (Notification.permission === "denied") return "blocked";
      return Notification.permission === "granted" &&
        stored(ownerKey) === accountId
        ? "on"
        : "off";
    },
    // Has to be called directly from a tap, otherwise iPhones do not ask.
    async enable(data) {
      if ((await Notification.requestPermission()) !== "granted") return false;
      await register(data);
      return true;
    },
    async disable(data) {
      const endpoint = await drop();
      if (endpoint)
        await request("/push/unsubscribe", {
          method: "POST",
          body: { endpoint },
          binding: data,
        });
    },
    // Repeats the registration once after opening the app or signing in.
    async sync(data) {
      if (!supported || !data.push || registered === data.me.id) return;
      const owner = stored(ownerKey);
      if (owner && owner !== data.me.id) await drop();
      if (this.state(data.me.id) === "on") await register(data);
    },
    forget: () => drop().catch(() => {}),
    // Notifications that were already seen in the app do not need to stay.
    async clear() {
      if (!supported) return;
      const registration = await navigator.serviceWorker.getRegistration();
      for (const item of (await registration?.getNotifications()) ?? [])
        item.close();
    },
    badge(count) {
      const done = count
        ? navigator.setAppBadge?.(count)
        : navigator.clearAppBadge?.();
      done?.catch(() => {});
    },
    hinted: () => stored(hintKey) !== null,
    hideHint: () => remember(hintKey, "1"),
  };
}
