// Separate QA-only listener. Always a disposable synthetic database, never configured production data.
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/index.mjs";
const args = process.argv.slice(2);
const cli = (name, fallback) => {
  const at = args.indexOf(name);
  return at < 0 ? fallback : args[at + 1];
};
const port = Number(cli("--port", "4173"));
const dir = mkdtempSync(join(tmpdir(), "zwei-phone-qa-"));
const backend = createApp({ dbPath: join(dir, "synthetic.sqlite") });
await new Promise((resolve, reject) => {
  backend.once("error", reject);
  backend.listen(0, "127.0.0.1", resolve);
});
const inner = backend.address().port;
const frame = `<!doctype html><html lang="de"><meta charset="utf-8"><title>ZWEI Smartphone QA</title><style>body{margin:0;padding:12px;background:#d9dedb;font:16px system-ui;text-align:center}button{padding:10px;margin:5px;font:inherit}iframe{display:block;width:390px;height:780px;border:6px solid #142b21;border-radius:20px;margin:10px auto;background:#fff}</style><p>Lokale Smartphone-Abnahme · Nur synthetische Testkonten</p><button onclick="phone.style.width='320px'">320 px</button><button onclick="phone.style.width='390px'">390 px</button><button onclick="phone.style.width='430px'">430 px</button><iframe title="ZWEI Smartphone" id="phone" src="/"></iframe></html>`;
const outer = http.createServer((req, res) => {
  if (req.url === "/__qa-mobile.html") {
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    return res.end(frame);
  }
  const request = http.request(
    {
      host: "127.0.0.1",
      port: inner,
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (incoming) => {
      const headers = { ...incoming.headers };
      delete headers["x-frame-options"];
      if (headers["content-security-policy"])
        headers["content-security-policy"] = headers[
          "content-security-policy"
        ].replace("frame-ancestors 'none'", "frame-ancestors 'self'");
      res.writeHead(incoming.statusCode, headers);
      incoming.pipe(res);
    },
  );
  request.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end("QA backend unavailable");
  });
  req.pipe(request);
});
await new Promise((resolve, reject) => {
  outer.once("error", reject);
  outer.listen(port, cli("--host", "0.0.0.0"), resolve);
});
console.log(`Disposable QA ready at http://127.0.0.1:${port}/__qa-mobile.html`);
const cleanup = () => {
  outer.close(() =>
    backend.close(() => {
      rmSync(dir, { recursive: true, force: true });
      process.exit(0);
    }),
  );
};
process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
