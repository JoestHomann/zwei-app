import { HttpError } from "./validation.mjs";

// Map images are fetched by the server, so the map provider sees neither the IP
// address nor the account of the person looking at a route. See
// https://operations.osmfoundation.org/policies/tiles/ for the rules applied here.
const minimumAge = 7 * 864e5;
const maxTiles = 600;
const maxBytes = 200000;

export function createTileSource({ referer, fetcher = fetch } = {}) {
  const cache = new Map();
  const pending = new Map();
  let requests = [];
  const remember = (key, tile) => {
    cache.delete(key);
    cache.set(key, tile);
    if (cache.size > maxTiles) cache.delete(cache.keys().next().value);
    return tile;
  };
  async function download(key, previous) {
    requests = requests.filter((time) => Date.now() - time < 60000);
    if (requests.length >= 240)
      throw new HttpError(429, "The map is busy. Please try again shortly.");
    requests.push(Date.now());
    try {
      const response = await fetcher(
        `https://tile.openstreetmap.org/${key}.png`,
        {
          headers: {
            "User-Agent":
              "ZWEI/0.1.0 (https://github.com/JoestHomann/zwei-app)",
            ...(referer ? { Referer: referer } : {}),
            ...(previous?.etag ? { "If-None-Match": previous.etag } : {}),
          },
          signal: AbortSignal.timeout(8000),
        },
      );
      const lifetime =
        Number(
          /max-age=(\d+)/.exec(response.headers.get("cache-control"))?.[1] ?? 0,
        ) * 1000;
      const expires = Date.now() + Math.max(minimumAge, lifetime);
      if (response.status === 304 && previous)
        return remember(key, { ...previous, expires });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("image/png")
      )
        throw new Error("Unavailable");
      const image = Buffer.from(await response.arrayBuffer());
      if (image.length > maxBytes) throw new Error("Unexpected size");
      return remember(key, {
        image,
        etag: response.headers.get("etag"),
        expires,
      });
    } catch {
      // An outdated map image is more useful than none.
      if (previous) return previous;
      throw new HttpError(503, "The map is temporarily unavailable.");
    }
  }
  return async function tile(z, x, y) {
    const [zoom, column, row] = [z, x, y].map(Number);
    if (
      ![z, x, y].every((part) => /^\d{1,7}$/.test(part)) ||
      zoom > 18 ||
      column >= 2 ** zoom ||
      row >= 2 ** zoom
    )
      throw new HttpError(404, "Not found");
    const key = `${zoom}/${column}/${row}`;
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now())
      return remember(key, cached).image;
    if (!pending.has(key))
      pending.set(
        key,
        download(key, cached).finally(() => pending.delete(key)),
      );
    return (await pending.get(key)).image;
  };
}
