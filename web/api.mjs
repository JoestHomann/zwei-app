export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}
export async function request(
  path,
  { method = "GET", body, binding, signal } = {},
) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (binding) {
    headers["X-Zwei-Actor"] = binding.me.id;
    headers["X-Zwei-Pair"] = binding.pair?.id ?? "none";
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch("/api" + path, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    let result = {};
    const raw = await response.text();
    if (raw) {
      try {
        result = JSON.parse(raw);
      } catch {
        throw new ApiError(
          "Die Server-Antwort konnte nicht gelesen werden.",
          response.status,
        );
      }
    }
    if (!response.ok)
      throw new ApiError(
        typeof result.error === "string"
          ? result.error
          : "Die Anfrage konnte nicht gespeichert werden.",
        response.status,
      );
    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      "Keine sichere Verbindung. Bitte erneut laden. Eingaben werden nicht automatisch wiederholt.",
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
