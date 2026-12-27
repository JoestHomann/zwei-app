// Development-only visual feedback for the local QA preview. See docs/VISUAL-FEEDBACK.md.
import http from "node:http";
import { fileURLToPath } from "node:url";

const script = "/__qa-agentation.js";
const api = "/__qa-agentation";
const tag = `<script type="module" src="${script}"></script>`;

export async function createFeedback({ port }) {
  // Annotations stay on this machine: ignore settings that would forward them elsewhere.
  for (const name of [
    "AGENTATION_API_KEY",
    "AGENTATION_WEBHOOK_URL",
    "AGENTATION_WEBHOOKS",
  ])
    delete process.env[name];
  const [{ build }, { startHttpServer }] = await Promise.all([
    import("esbuild"),
    import("agentation-mcp"),
  ]);
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("client.mjs", import.meta.url))],
    bundle: true,
    write: false,
    minify: true,
    format: "esm",
    target: "es2022",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const client = Buffer.from(bundle.outputFiles[0].contents);
  const server = startHttpServer(port, undefined, { host: "127.0.0.1" });
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", (error) =>
      reject(
        error.code === "EADDRINUSE"
          ? new Error(
              `Feedback port ${port} is in use. Choose another with --feedback-port or start with --no-feedback.`,
            )
          : error,
      ),
    );
  });

  function proxy(req, res) {
    const request = http.request(
      {
        host: "127.0.0.1",
        port,
        path: req.url.slice(api.length),
        method: req.method,
        headers: { ...req.headers, host: `127.0.0.1:${port}` },
      },
      (incoming) => {
        res.writeHead(incoming.statusCode, incoming.headers);
        incoming.pipe(res);
      },
    );
    request.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end("Feedback server unavailable");
    });
    // The toolbar holds an event stream open. Release it when the page goes away.
    res.on("close", () => request.destroy());
    req.pipe(request);
  }

  return {
    // Returns true when the request belongs to the feedback tool.
    handle(req, res) {
      if (req.url === script && req.method === "GET") {
        res.writeHead(200, {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(client);
        return true;
      }
      if (!req.url.startsWith(`${api}/`)) return false;
      proxy(req, res);
      return true;
    },
    isAppShell: (req) =>
      req.method === "GET" &&
      ["/", "/index.html"].includes(req.url.split("?")[0]),
    addToolbar: (html) => html.replace("</body>", `${tag}</body>`),
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}
