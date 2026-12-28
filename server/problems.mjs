import { randomBytes } from "node:crypto";

// Segments with digits or other characters are IDs, barcodes or map positions.
const routeOf = (path) =>
  path
    .split("/")
    .map((part) => (/^[a-z-]{0,24}$/.test(part) ? part : ":id"))
    .join("/");
// The first line of our own code in the stack, such as "store.mjs:312".
const placeOf = (error) =>
  /[\\/]server[\\/]([\w-]+\.mjs:\d+)/.exec(error?.stack ?? "")?.[1] ??
  "unknown";
const causeOf = (error) =>
  [error?.name, error?.code, error?.errcode].filter(Boolean).join(" ") ||
  "unknown";

// Writes one line about a failed request and returns its reference. Messages of errors
// can repeat what a person entered, so they are left out like accounts and content.
export function reportProblem(
  error,
  { method, path, status, version, log = console.error },
) {
  const reference = randomBytes(4).toString("hex");
  log(
    "Request failed",
    JSON.stringify({
      reference,
      request: `${method} ${routeOf(path)}`,
      status,
      cause: causeOf(error),
      at: placeOf(error),
      version,
    }),
  );
  return reference;
}
