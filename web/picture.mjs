// Lets a person choose the visible part of a profile picture. What the canvas shows is
// exactly what is saved, and drawing the photo again also removes its location data.
const size = 512;
// Enough detail for the closest crop without keeping a full camera photo in memory.
const maxSource = 2048;
const maxZoom = 4;

// Keeps the square inside the photo. The centre is given in pixels of the photo.
export function cropSquare({ width, height }, { x, y, zoom }) {
  const scale = Math.min(maxZoom, Math.max(1, zoom));
  const side = Math.min(width, height) / scale;
  const inside = (value, length) =>
    Math.min(length - side / 2, Math.max(side / 2, value));
  return { x: inside(x, width), y: inside(y, height), zoom: scale, side };
}

async function readImage(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, maxSource / Math.max(image.width, image.height));
  const source = document.createElement("canvas");
  source.width = Math.max(1, Math.round(image.width * scale));
  source.height = Math.max(1, Math.round(image.height * scale));
  const context = source.getContext("2d");
  // A JPEG has no transparency, which would otherwise turn black.
  context.fillStyle = "white";
  context.fillRect(0, 0, source.width, source.height);
  context.drawImage(image, 0, 0, source.width, source.height);
  image.close();
  return source;
}

// `save` returns a message when the picture could not be saved yet.
export function createPictureEditor({ root, save }) {
  let source = null,
    view = null,
    saving = false;
  const pointers = new Map();
  let moved = false;
  root.innerHTML = `<div class="share-body"><div class="row"><h2 id="picture-title">Profile picture</h2><button type="button" class="secondary icon-btn" data-picture="cancel">Cancel</button></div><p class="share-problem" role="alert"></p><canvas width="${size}" height="${size}" tabindex="0" role="application" aria-label="Your picture. Move it with the arrow keys." aria-describedby="picture-hint"></canvas><p id="picture-hint" class="subtext">Drag the photo to move it, or tap the spot that should be in the middle.</p><label>Zoom<input type="range" min="1" max="${maxZoom}" step="0.01" value="1"></label><button type="button" class="primary full" data-picture="save">Use picture</button></div>`;
  const canvas = root.querySelector("canvas"),
    slider = root.querySelector("input"),
    problem = root.querySelector(".share-problem"),
    saveButton = root.querySelector('[data-picture="save"]');

  function show(next) {
    view = cropSquare(source, next);
    slider.value = view.zoom;
    const { x, y, side } = view;
    canvas
      .getContext("2d")
      .drawImage(
        source,
        x - side / 2,
        y - side / 2,
        side,
        side,
        0,
        0,
        size,
        size,
      );
  }
  // Pixels of the photo for each pixel on the screen.
  const ratio = () => view.side / canvas.getBoundingClientRect().width;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  canvas.addEventListener("pointerdown", (event) => {
    if (saving || pointers.size === 2) return;
    if (!pointers.size) moved = false;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) moved = true;
  });
  canvas.addEventListener("pointermove", (event) => {
    const last = pointers.get(event.pointerId);
    if (!last || saving) return;
    const dx = event.clientX - last.x,
      dy = event.clientY - last.y;
    // A finger is never perfectly still during a tap.
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true;
    const before = spread();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = spread();
    const step = ratio() / pointers.size;
    show({
      x: view.x - dx * step,
      y: view.y - dy * step,
      zoom: before && after ? (view.zoom * after) / before : view.zoom,
    });
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!pointers.delete(event.pointerId) || moved || saving) return;
    const box = canvas.getBoundingClientRect();
    show({
      x: view.x + (event.clientX - box.left - box.width / 2) * ratio(),
      y: view.y + (event.clientY - box.top - box.height / 2) * ratio(),
      zoom: view.zoom,
    });
  });
  canvas.addEventListener("pointercancel", (event) =>
    pointers.delete(event.pointerId),
  );
  canvas.addEventListener("keydown", (event) => {
    const [dx, dy] =
      {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[event.key] ?? [];
    if (dx === undefined || saving) return;
    event.preventDefault();
    const step = view.side / 20;
    show({ ...view, x: view.x + dx * step, y: view.y + dy * step });
  });
  slider.addEventListener("input", () =>
    show({ ...view, zoom: Number(slider.value) }),
  );
  root
    .querySelector('[data-picture="cancel"]')
    .addEventListener("click", () => root.close());
  saveButton.addEventListener("click", async () => {
    if (saving) return;
    const current = source;
    saving = saveButton.disabled = slider.disabled = true;
    saveButton.textContent = "Saving…";
    problem.textContent = "";
    const message = await save(canvas.toDataURL("image/jpeg", 0.85));
    // It may have been closed, or opened again with another photo.
    if (source !== current) return;
    if (!message) return root.close();
    ready();
    problem.textContent = message;
  });
  function ready() {
    saving = saveButton.disabled = slider.disabled = false;
    saveButton.textContent = "Use picture";
  }
  root.addEventListener("close", () => {
    source = view = null;
    pointers.clear();
    canvas.getContext("2d").clearRect(0, 0, size, size);
  });

  return {
    // Rejects when the file is not a readable image.
    async open(file, stillWanted = () => true) {
      const next = await readImage(file);
      if (!stillWanted()) return;
      if (root.open) root.close();
      source = next;
      pointers.clear();
      problem.textContent = "";
      ready();
      show({ x: next.width / 2, y: next.height / 2, zoom: 1 });
      root.showModal();
      canvas.focus({ preventScroll: true });
    },
    close: () => root.open && root.close(),
  };
}
