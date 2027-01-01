/* Only immutable application shell files. Never handle or cache API responses. */
// The server fills in the version, so each release installs its own offline copy.
const CACHE = "zwei-shell-__ZWEI_VERSION__";
const ASSETS = [
  "/",
  "/index.html",
  "/style.css",
  "/app.mjs",
  "/api.mjs",
  "/session.mjs",
  "/share.mjs",
  "/domain.mjs",
  "/drafts.mjs",
  "/update.mjs",
  "/push.mjs",
  "/views.mjs",
  "/calories.mjs",
  "/calories-view.mjs",
  "/week.mjs",
  "/active-week.mjs",
  "/weight-check.mjs",
  "/diary-view.mjs",
  "/diary.mjs",
  "/meal-planner.mjs",
  "/feed.mjs",
  "/reactions.mjs",
  "/activities.mjs",
  "/moments.mjs",
  "/together.mjs",
  "/picture.mjs",
  "/photos.mjs",
  "/layout.mjs",
  "/nutrition.mjs",
  "/ingredients.mjs",
  "/recipes.mjs",
  "/recipe-photos.mjs",
  "/suggestions.mjs",
  "/setup.mjs",
  "/track.mjs",
  "/gpx.mjs",
  "/map.mjs",
  "/recorder.mjs",
  "/exercises.mjs",
  "/exercise-poses.mjs",
  "/figure.mjs",
  "/training.mjs",
  "/training-view.mjs",
  "/trainer.mjs",
  "/scanner.mjs",
  "/vendor/barcode.mjs",
  "/vendor/emojis.mjs",
  "/calendar.mjs",
  "/manifest.webmanifest",
  "/fonts/barlow-condensed-latin-700-normal.woff2",
  "/fonts/barlow-condensed-latin-ext-700-normal.woff2",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          ASSETS.map((path) => new Request(path, { cache: "reload" })),
        ),
      )
      // Safe while an older page is open: it has already loaded all of its modules.
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("zwei-shell-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      ),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !ASSETS.includes(url.pathname) ||
    url.search
  )
    return;
  event.respondWith(
    fetch(event.request).catch(() =>
      caches.match(url.pathname).then((hit) => hit || Response.error()),
    ),
  );
});
/* Notifications name what happened. Their content is only loaded inside the app. */
self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // Every push has to show a notification, otherwise iPhones withdraw the permission.
  }
  event.waitUntil(
    self.registration
      .showNotification(message.title || "ZWEI", {
        body: message.body || "There is something new.",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        data: { tab: message.tab === "plan" ? "plan" : "today" },
      })
      .then(() => self.registration.getNotifications())
      .then((shown) => self.navigator.setAppBadge?.(Math.max(1, shown.length)))
      .catch(() => {}),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { tab } = event.notification.data;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async ([client]) => {
        if (!client) return self.clients.openWindow("/#" + tab);
        client.postMessage({ open: tab });
        await client.focus();
      }),
  );
});
