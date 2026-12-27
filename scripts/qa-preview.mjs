// Separate QA-only listener. Always a disposable synthetic database, never configured production data.
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/index.mjs";
import { escape } from "../web/domain.mjs";
import { seedTestAccounts, testAccounts } from "./test-accounts.mjs";
import { previewFile } from "./chatgpt.mjs";
if (process.env.NODE_ENV === "production")
  throw new Error("The QA preview must not run in production");
const args = process.argv.slice(2);
const cli = (name, fallback) => {
  const at = args.indexOf(name);
  return at < 0 ? fallback : args[at + 1];
};
const port = Number(cli("--port", "4173"));
const host = cli("--host", "127.0.0.1");
if (host !== "127.0.0.1" || !Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("QA uses loopback only and requires a fixed port (1–65535)");
const feedbackPort = Number(cli("--feedback-port", "4747"));
if (
  !Number.isInteger(feedbackPort) ||
  feedbackPort < 1 ||
  feedbackPort > 65535 ||
  feedbackPort === port
)
  throw new Error("The feedback port must be a separate port (1–65535)");
// Loaded on demand so --no-feedback works without the Agentation packages.
const feedback = args.includes("--no-feedback")
  ? null
  : await (
      await import("./feedback/server.mjs")
    ).createFeedback({ port: feedbackPort });
const origin = `http://${host}:${port}`;
const dir = mkdtempSync(join(tmpdir(), "zwei-phone-qa-"));
const messages = [];
const backend = createApp({
  dbPath: join(dir, "synthetic.sqlite"),
  origin,
  chatgptFile: previewFile,
  pushFile: join(dir, "push.json"),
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
const seeded = !args.includes("--no-accounts");
if (seeded) {
  await seedTestAccounts({
    url: `http://127.0.0.1:${inner}`,
    origin,
    // Mail delivery is independent of the HTTP response, so wait briefly for it.
    async takeMail(to) {
      for (let i = 0; i < 100; i++) {
        const mail = messages.find((message) => message.to === to);
        if (mail) return mail;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error("The test account email was not delivered");
    },
  });
  messages.length = 0;
}
const accountList = seeded
  ? `<p>Test accounts, already connected:</p>${testAccounts.map((account) => `<p><strong>${escape(account.name)}</strong> · <code>${escape(account.email)}</code> · <code>${escape(account.password)}</code></p>`).join("")}`
  : "";
const frame = `<!doctype html><html lang="en"><meta charset="utf-8"><title>ZWEI Smartphone QA</title><style>body{margin:0;padding:12px;background:#e5e5e5;font:16px system-ui;text-align:center}button{padding:10px;margin:5px;font:inherit}iframe{display:block;width:390px;height:780px;border:6px solid #181818;border-radius:20px;margin:10px auto;background:#fff}</style><p>Local mobile QA · Synthetic test accounts only</p><p><a href="/__qa-mail.html" target="_blank" rel="noopener noreferrer">Open test inbox</a></p>${accountList}<button onclick="phone.style.width='320px'">320 px</button><button onclick="phone.style.width='390px'">390 px</button><button onclick="phone.style.width='430px'">430 px</button><iframe title="ZWEI Smartphone" id="phone" src="/"></iframe></html>`;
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
      `<!doctype html><html lang="en"><meta charset="utf-8"><title>ZWEI Test Inbox</title><style>body{font:16px system-ui;max-width:740px;margin:24px auto;padding:16px}article{border-top:1px solid #ccc;padding:12px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><h1>ZWEI Test Inbox</h1><p>Local synthetic messages only. <a href="/__qa-mail.html">Refresh</a></p>${messages.length ? messages.map((message) => `<article><h2>${escape(message.subject)}</h2><p>To: ${escape(message.to)}</p><pre>${escape(message.text)}</pre>${message.link ? `<a href="${escape(message.link)}" rel="noreferrer">Open account link</a>` : ""}</article>`).join("") : "<p>No messages yet.</p>"}</html>`,
    );
  }
  if (req.url === "/__qa-mobile.html") {
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    return res.end(frame);
  }
  if (feedback?.handle(req, res)) return;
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
      if (feedback?.isAppShell(req) && incoming.statusCode === 200) {
        const chunks = [];
        incoming.on("data", (chunk) => chunks.push(chunk));
        incoming.on("end", () => {
          const html = feedback.addToolbar(Buffer.concat(chunks).toString());
          headers["content-length"] = Buffer.byteLength(html);
          res.writeHead(200, headers);
          res.end(html);
        });
        return;
      }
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
if (seeded) console.log(`Test accounts: listed at ${origin}/__qa-mobile.html`);
if (feedback)
  console.log(
    `Visual feedback toolbar: on (Agentation server on port ${feedbackPort})`,
  );
const cleanup = async () => {
  await feedback?.close();
  outer.close(() =>
    backend.close(() => {
      rmSync(dir, { recursive: true, force: true });
      process.exit(0);
    }),
  );
};
process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
