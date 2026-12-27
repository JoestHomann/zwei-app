// Full-screen barcode scanner. Pictures are read on the device and never uploaded.
const reader = () => import("./vendor/barcode.mjs");

function greyscale(source, width, height, crop) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  crop(context);
  const { data } = context.getImageData(0, 0, width, height);
  const luminance = new Uint8ClampedArray(width * height);
  for (let i = 0; i < luminance.length; i++)
    luminance[i] =
      (data[i * 4] * 306 + data[i * 4 + 1] * 601 + data[i * 4 + 2] * 117) >> 10;
  return luminance;
}

// Reads the middle of the picture, where the frame on screen asks for the barcode.
function readFrame(video, readBarcode) {
  const { videoWidth, videoHeight } = video;
  if (!videoWidth) return null;
  const cropHeight = videoHeight * 0.5,
    scale = Math.min(1, 960 / videoWidth),
    width = Math.round(videoWidth * scale),
    height = Math.round(cropHeight * scale);
  return readBarcode(
    greyscale(video, width, height, (context) =>
      context.drawImage(
        video,
        0,
        videoHeight * 0.25,
        videoWidth,
        cropHeight,
        0,
        0,
        width,
        height,
      ),
    ),
    width,
    height,
  );
}

export async function readPhoto(file) {
  const { readBarcode } = await reader();
  const image = await createImageBitmap(file);
  try {
    for (const size of [1200, 2000, 700])
      for (const turned of [false, true]) {
        const scale = Math.min(1, size / Math.max(image.width, image.height)),
          w = Math.round(image.width * scale),
          h = Math.round(image.height * scale),
          width = turned ? h : w,
          height = turned ? w : h;
        const code = readBarcode(
          greyscale(image, width, height, (context) => {
            if (turned) {
              context.translate(width, 0);
              context.rotate(Math.PI / 2);
            }
            context.drawImage(image, 0, 0, w, h);
          }),
          width,
          height,
          true,
        );
        if (code) return code;
      }
    return null;
  } finally {
    image.close();
  }
}

export function createScanner({ root, app }) {
  let stream = null,
    timer = null,
    finish = null,
    opened = 0;
  const say = (message) => {
    const status = root.querySelector("[data-scanner-status]");
    if (status) status.textContent = message;
  };
  function stopCamera() {
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  function close(code = null) {
    if (!finish) return;
    opened++;
    stopCamera();
    root.hidden = true;
    root.replaceChildren();
    app.inert = false;
    document.documentElement.classList.remove("is-recording");
    const done = finish;
    finish = null;
    done(code);
  }
  async function startCamera() {
    const session = opened;
    const current = () => session === opened && finish && !document.hidden;
    const unavailable =
      "The camera is not available. Take a photo or enter the number instead.";
    if (!navigator.mediaDevices?.getUserMedia) return say(unavailable);
    try {
      const [camera, { readBarcode }] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: "environment",
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        }),
        reader(),
      ]);
      if (!current()) {
        camera.getTracks().forEach((track) => track.stop());
        return;
      }
      stopCamera();
      stream = camera;
      const video = root.querySelector("video");
      video.srcObject = stream;
      await video.play();
      say("Hold the barcode inside the frame.");
      let previous = null;
      const look = () => {
        if (!current()) return;
        const code = readFrame(video, readBarcode);
        // Two equal readings in a row rule out most misreadings.
        if (code && code === previous) return close(code);
        if (code) previous = code;
        timer = setTimeout(look, 100);
      };
      look();
    } catch (error) {
      if (session !== opened) return;
      say(
        error?.name === "NotAllowedError"
          ? "Camera access is off. Allow it in your device settings, take a photo or enter the number instead."
          : unavailable,
      );
    }
  }
  root.addEventListener("click", (event) => {
    if (event.target.closest("[data-scanner-close]")) close();
  });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  root.addEventListener("submit", (event) => {
    event.preventDefault();
    close(new FormData(event.target).get("code").trim());
  });
  root.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const session = opened;
    event.target.value = "";
    say("Reading the photo …");
    const code = await readPhoto(file).catch(() => null);
    if (session !== opened) return;
    if (code) close(code);
    else say("No barcode found. Move closer, avoid glare or enter the number.");
  });
  document.addEventListener("visibilitychange", () => {
    if (!finish) return;
    if (document.hidden) stopCamera();
    else startCamera();
  });
  return {
    close: () => close(),
    // Resolves to the digits of a barcode, or null when the person closes the scanner.
    open() {
      close();
      root.innerHTML = `<div class="scanner-content"><div class="row"><h1 tabindex="-1">Scan a product</h1><button type="button" class="secondary icon-btn" data-scanner-close>Close</button></div><div class="scanner-view"><video muted playsinline aria-hidden="true"></video><div class="scanner-frame" aria-hidden="true"></div></div><p role="status" data-scanner-status>Starting the camera …</p><label class="btn secondary full scanner-photo">Take or choose a photo<input type="file" accept="image/*"></label><form class="form"><label>Number below the barcode<input name="code" inputmode="numeric" autocomplete="off" pattern="[0-9]{8,14}" maxlength="14" title="8 to 14 digits" required></label><button type="submit" class="solid full">Look up number</button></form><p class="note">Pictures stay on your device. Only the number is looked up.</p></div>`;
      root.hidden = false;
      app.inert = true;
      document.documentElement.classList.add("is-recording");
      root.querySelector("h1").focus();
      startCamera();
      return new Promise((resolve) => (finish = resolve));
    },
  };
}
