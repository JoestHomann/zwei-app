import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const requireCheck = (condition, message) => {
  if (!condition) throw new Error(message);
};

export async function verifyDeployment(origin, { allowLoopback = false } = {}) {
  const url = new URL(origin);
  requireCheck(
    origin === url.origin &&
      (url.protocol === "https:" ||
        (allowLoopback &&
          url.protocol === "http:" &&
          url.hostname === "127.0.0.1")),
    "Use the exact HTTPS origin of the deployed app.",
  );
  const get = (path) =>
    fetch(new URL(path, origin), {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  const health = await get("/api/health");
  requireCheck(health.ok, "The health endpoint is unavailable.");
  requireCheck(
    health.headers.get("cache-control")?.includes("no-store"),
    "API responses must not be cached.",
  );
  requireCheck(
    health.headers.get("strict-transport-security")?.includes("max-age="),
    "Production HTTPS security headers are missing.",
  );
  const status = await health.json();
  requireCheck(
    status.ok === true &&
      status.emailVerificationRequired === true &&
      (!status.registrationEnabled || status.registrationCodeRequired === true),
    "Account verification or registration protection is missing.",
  );

  const root = await get("/");
  requireCheck(
    root.ok && root.headers.get("x-frame-options") === "DENY",
    "App shell or frame protection is unavailable.",
  );
  const html = await root.text();
  requireCheck(
    html.includes('rel="manifest"') &&
      html.includes('rel="apple-touch-icon"') &&
      html.includes("viewport-fit=cover"),
    "iPhone home-screen installation metadata is missing.",
  );
  requireCheck(
    /^[0-9a-f]{12}$/.test(status.version) &&
      html.includes(`name="zwei-version" content="${status.version}"`),
    "The app shell does not carry the version that installed apps compare.",
  );
  requireCheck(
    !/__qa-|agentation/i.test(html),
    "The app shell contains a development-only tool.",
  );

  const manifestResponse = await get("/manifest.webmanifest");
  requireCheck(
    manifestResponse.ok &&
      manifestResponse.headers
        .get("content-type")
        ?.includes("application/manifest+json"),
    "The app manifest is unavailable or has the wrong content type.",
  );
  const manifest = await manifestResponse.json();
  requireCheck(
    manifest.display === "standalone" &&
      manifest.id === "/" &&
      manifest.start_url === "/" &&
      manifest.scope === "/",
    "The PWA manifest does not describe the standalone app.",
  );
  for (const size of ["192x192", "512x512"]) {
    const icon = manifest.icons?.find((item) => item.sizes === size);
    requireCheck(
      icon &&
        typeof icon.src === "string" &&
        new URL(icon.src, origin).origin === origin,
      `The ${size} app icon is missing.`,
    );
    const image = await get(icon.src);
    requireCheck(
      image.ok && image.headers.get("content-type")?.startsWith("image/png"),
      `The ${size} app icon cannot be loaded.`,
    );
    await image.arrayBuffer();
  }

  for (const path of [
    "/sw.js",
    "/app.mjs",
    "/api.mjs",
    "/session.mjs",
    "/share.mjs",
    "/domain.mjs",
    "/drafts.mjs",
    "/update.mjs",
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
    "/together.mjs",
    "/moments.mjs",
    "/picture.mjs",
    "/photos.mjs",
    "/layout.mjs",
    "/nutrition.mjs",
    "/push.mjs",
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
    "/style.css",
  ]) {
    const response = await get(path);
    requireCheck(
      response.ok &&
        response.headers.get("cache-control")?.includes("no-cache"),
      `Application asset unavailable or not revalidated: ${path}`,
    );
    await response.arrayBuffer();
  }
  const privateView = await get("/api/dashboard");
  requireCheck(
    privateView.status === 401 &&
      privateView.headers.get("cache-control")?.includes("no-store"),
    "An unauthenticated dashboard request must be denied without caching.",
  );
  await privateView.arrayBuffer();
  for (const path of [
    "/__qa-mail.html",
    "/__qa-mobile.html",
    "/__qa-agentation.js",
    "/__qa-agentation/health",
    "/domain.test.mjs",
  ]) {
    const response = await get(path);
    requireCheck(
      response.status === 404,
      `A local QA or test route is exposed: ${path}`,
    );
    await response.arrayBuffer();
  }
  return { registrationEnabled: status.registrationEnabled };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const internal = process.argv[2] === "--internal";
    const target = internal ? "http://127.0.0.1:3000" : process.argv[2];
    if (!target || process.argv.length !== 3)
      throw new Error(
        "Usage: npm run deploy:verify -- https://your-app-domain or --internal",
      );
    const result = await verifyDeployment(target, { allowLoopback: internal });
    console.log(
      `Production endpoint and PWA checks passed. Registration is ${result.registrationEnabled ? "code-protected" : "closed"}.`,
    );
  } catch (error) {
    console.error(`Deployment verification failed: ${error.message}`);
    process.exitCode = 1;
  }
}
