export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}
export async function request(
  path,
  { method = "GET", body, binding, signal, timeout = 15000, blob = false } = {},
) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (binding) {
    headers["X-Zwei-Actor"] = binding.me.id;
    headers["X-Zwei-Pair"] = binding.pair?.id ?? "none";
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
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
    if (blob && response.ok) return await response.blob();
    let result = {};
    const raw = await response.text();
    if (raw) {
      try {
        result = JSON.parse(raw);
      } catch {
        throw new ApiError(
          "The server response could not be read.",
          response.status,
        );
      }
    }
    if (!response.ok)
      throw new ApiError(
        typeof result.error === "string"
          ? result.error
          : "The request could not be saved.",
        response.status,
      );
    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      "Could not reach ZWEI. Check your internet connection and try again. Your request was not repeated automatically.",
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
