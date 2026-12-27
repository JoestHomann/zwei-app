import { mapLayout } from "./track.mjs";

const svg = "http://www.w3.org/2000/svg";
// Draws a route into `el`. Existing map images are reused, so live updates do not flicker.
export function drawMap(el, segments, { center = null, label = "" } = {}) {
  const layout = mapLayout(segments, {
    width: el.clientWidth,
    height: el.clientHeight,
    center,
  });
  if (!layout) return;
  if (!el.querySelector(".map-tiles")) {
    el.innerHTML =
      '<div class="map-tiles" aria-hidden="true"></div><a class="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';
    const drawing = document.createElementNS(svg, "svg");
    drawing.setAttribute("role", "img");
    drawing.setAttribute("aria-label", label);
    el.querySelector(".map-tiles").after(drawing);
  }
  const holder = el.querySelector(".map-tiles");
  const images = new Map(
    Array.from(holder.children, (image) => [image.dataset.key, image]),
  );
  for (const { key, left, top } of layout.tiles) {
    let image = images.get(key);
    images.delete(key);
    if (!image) {
      image = document.createElement("img");
      image.dataset.key = key;
      image.alt = "";
      // The route stays visible on a plain background without the map image.
      image.addEventListener("error", () => image.remove());
      image.src = "/api/map/" + key;
      holder.append(image);
    }
    image.style.transform = `translate(${left}px, ${top}px)`;
  }
  for (const image of images.values()) image.remove();
  const drawing = el.querySelector("svg");
  drawing.replaceChildren(
    ...["map-line-edge", "map-line"].flatMap((style) =>
      layout.lines.map((line) => {
        const path = document.createElementNS(svg, "polyline");
        path.setAttribute("class", style);
        path.setAttribute("points", line.map((xy) => xy.join()).join(" "));
        return path;
      }),
    ),
  );
  const last = layout.lines.at(-1)?.at(-1);
  if (last) {
    const dot = document.createElementNS(svg, "circle");
    dot.setAttribute("class", "map-position");
    dot.setAttribute("cx", last[0]);
    dot.setAttribute("cy", last[1]);
    dot.setAttribute("r", 7);
    drawing.append(dot);
  }
}
