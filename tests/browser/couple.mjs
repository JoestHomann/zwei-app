// Two phones in a real browser against a disposable server with synthetic accounts.
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { createApp } from "../../server/index.mjs";
import {
  seedTestAccounts,
  testAccounts,
} from "../../scripts/test-accounts.mjs";

const engines = { chromium, webkit };
const engineName = process.env.ZWEI_BROWSER || "chromium";
const engine = engines[engineName];
if (!engine) throw new Error("ZWEI_BROWSER must be chromium or webkit");
const failures = process.env.ZWEI_BROWSER_FAILURES;
const viewport = { width: 390, height: 844 };

let browser;
export const openBrowser = async () => (browser = await engine.launch());
export const closeBrowser = () => browser?.close();

// Each test has its own server and database, so tests never depend on each other.
export async function startCouple(t, { accounts = true } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "zwei-browser-"));
  const mail = [];
  const contexts = [];
  const problems = [];
  // The server needs its own address before it starts.
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = createApp({
    dbPath: join(dir, "synthetic.sqlite"),
    origin,
    sendMail: (message) => mail.push(message),
    // Tests must not depend on other services.
    productFetch: unreachable,
    mapFetch: unreachable,
  });
  t.after(async () => {
    try {
      if (!t.passed && failures) await keepScreenshots(t, contexts);
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await rm(dir, { recursive: true, force: true });
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const takeMail = async (to) => {
    for (let i = 0; i < 100; i++) {
      const at = mail.findIndex((message) => message.to === to);
      if (at >= 0) return mail.splice(at, 1)[0];
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("The account email was not delivered");
  };
  if (accounts) await seedTestAccounts({ url: origin, origin, takeMail });
  return {
    takeMail,
    problems,
    async phone(options = {}) {
      const context = await browser.newContext({
        baseURL: origin,
        viewport,
        hasTouch: true,
        isMobile: true,
        locale: "en-GB",
        timezoneId: "Europe/Berlin",
        ...options,
      });
      contexts.push(context);
      context.setDefaultTimeout(10000);
      const page = await context.newPage();
      page.on("pageerror", (error) => problems.push(error.message));
      await page.goto("/");
      return page;
    },
  };
}
const unreachable = async () => {
  throw new Error("No other services in browser tests");
};
async function freePort() {
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}
async function keepScreenshots(t, contexts) {
  await mkdir(failures, { recursive: true });
  const name = `${engineName}-${t.name.replace(/\W+/g, "-")}`;
  for (const [i, context] of contexts.entries())
    for (const page of context.pages())
      await page
        .screenshot({
          path: join(failures, `${name}-${i + 1}.png`),
          fullPage: true,
        })
        .catch(() => {});
}

export const [alex, sam] = testAccounts;
export async function signIn(page, { email, password }) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await main(page).getByRole("button", { name: "Sign in" }).last().click();
  await page.getByRole("heading", { name: "Today", level: 1 }).waitFor();
}
export const main = (page) => page.locator("#main");
export const openTab = async (page, name) => {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name })
    .click();
  await page.getByRole("heading", { name, level: 1 }).waitFor();
};
// Profile is headed by the name of the person.
export const openProfile = async (page) => {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Profile" })
    .click();
  await page.locator(".profile-card").waitFor();
};
export const notice = (page, text) =>
  page.locator("#notice").getByText(text).waitFor();
export const post = (page, text) =>
  main(page).locator("article.post").filter({ hasText: text });
