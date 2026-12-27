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
  "/views.mjs",
  "/feed.mjs",
  "/layout.mjs",
  "/nutrition.mjs",
  "/ingredients.mjs",
  "/setup.mjs",
  "/track.mjs",
  "/map.mjs",
  "/recorder.mjs",
  "/scanner.mjs",
  "/vendor/barcode.mjs",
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
