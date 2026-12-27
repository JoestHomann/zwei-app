// Separate QA-only listener. Always a disposable synthetic database, never configured production data.
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/index.mjs";
import { escape } from "../web/domain.mjs";
const args = process.argv.slice(2);
const cli = (name, fallback) => {
  const at = args.indexOf(name);
  return at < 0 ? fallback : args[at + 1];
};
const port = Number(cli("--port", "4173"));
const host = cli("--host", "127.0.0.1");
if (host !== "127.0.0.1" || !Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("QA uses loopback only and requires a fixed port (1–65535)");
const origin = `http://${host}:${port}`;
const dir = mkdtempSync(join(tmpdir(), "zwei-phone-qa-"));
const messages = [];
const backend = createApp({
  dbPath: join(dir, "synthetic.sqlite"),
  origin,
  sendMail(message) {
    messages.unshift(message);
    if (messages.length > 100) messages.pop();
  },
});
await new Promise((resolve, reject) => {
  backend.once("error", reject);
  backend.listen(0, "127.0.0.1", resolve);
});
const inner = backend.address().port;
const frame = `<!doctype html><html lang="de"><meta charset="utf-8"><title>ZWEI Smartphone QA</title><style>body{margin:0;padding:12px;background:#d9dedb;font:16px system-ui;text-align:center}button{padding:10px;margin:5px;font:inherit}iframe{display:block;width:390px;height:780px;border:6px solid #142b21;border-radius:20px;margin:10px auto;background:#fff}</style><p>Lokale Smartphone-Abnahme · Nur synthetische Testkonten</p><p><a href="/__qa-mail.html" target="_blank" rel="noopener noreferrer">Testpostfach öffnen</a></p><button onclick="phone.style.width='320px'">320 px</button><button onclick="phone.style.width='390px'">390 px</button><button onclick="phone.style.width='430px'">430 px</button><iframe title="ZWEI Smartphone" id="phone" src="/"></iframe></html>`;
const outer = http.createServer((req, res) => {
  if (req.headers.host !== `${host}:${port}`) {
    res.writeHead(403);
    return res.end("Local QA host only");
  }
  if (req.url === "/__qa-mail.html" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    });
    return res.end(
      `<!doctype html><html lang="de"><meta charset="utf-8"><title>ZWEI Testpostfach</title><style>body{font:16px system-ui;max-width:740px;margin:24px auto;padding:16px}article{border-top:1px solid #ccc;padding:12px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><h1>ZWEI Testpostfach</h1><p>Nur lokale synthetische Nachrichten. <a href="/__qa-mail.html">Aktualisieren</a></p>${messages.length ? messages.map((message) => `<article><h2>${escape(message.subject)}</h2><p>An: ${escape(message.to)}</p><pre>${escape(message.text)}</pre>${message.link ? `<a href="${escape(message.link)}" rel="noreferrer">Kontolink öffnen</a>` : ""}</article>`).join("") : "<p>Noch keine Nachrichten.</p>"}</html>`,
    );
  }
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
  outer.listen(port, host, resolve);
});
console.log(`Disposable QA ready at http://127.0.0.1:${port}/__qa-mobile.html`);
console.log(`Local test inbox: ${origin}/__qa-mail.html`);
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
