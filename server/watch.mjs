import { statfsSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { email } from "./validation.mjs";

// Warnings by email for the person who runs the server. Nobody has to look at a page:
// a message arrives when something needs attention, and a short summary once a week.
const minute = 60000;
const hour = 60 * minute;
const day = 24 * hour;
const window = 15 * minute;
const keep = 35 * day;
const limits = { login: 10, error: 5 };
export const diskLimit = 85;
const diskPause = day;
const pause = 6 * hour;
const sshPause = 12 * hour;
const retry = 15 * minute;
// The server reports at least hourly that it still looks for SSH logins.
const sshSilence = 3 * hour;
// Monday, 07:00 UTC. Day 4 after the start of Unix time was a Monday.
const summaryOffset = 4 * day + 7 * hour;
const lastSummary = (time) =>
  time - ((((time - summaryOffset) % (7 * day)) + 7 * day) % (7 * day));

const format = (time, options) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    ...options,
  }).format(time);
const moment = (time) =>
  format(time, { dateStyle: "medium", timeStyle: "short" });
const dayOf = (time) => format(time, { dateStyle: "medium" });
const gigabytes = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;

// The database volume lies on the disk of the server, so this covers the whole server.
export function diskUsage(path) {
  const { blocks, bfree, bavail, bsize } = statfsSync(path);
  const used = blocks - bfree;
  return {
    percent: Math.ceil((used / (used + bavail)) * 100),
    free: bavail * bsize,
  };
}

// Reads lines such as
// "1798830000.123456 host sshd[7]: Accepted publickey for root from 192.0.2.1 port 5 ssh2: ED25519 SHA256:abc"
export function parseSshLogins(lines) {
  return lines.split("\n").flatMap((line) => {
    const found =
      /^(\d+)(?:\.\d+)? \S+ sshd(?:-session)?\[\d+\]: Accepted (\S+) for (\S+) from (\S+) port \d+(?:.*?(SHA256:\S+))?/.exec(
        line,
      );
    if (!found) return [];
    const [, seconds, method, user, address, key] = found;
    return [{ time: Number(seconds) * 1000, method, user, address, key }];
  });
}

// Keeps its own small file next to the database. The data of the couple is never read,
// and the script for SSH logins can write to it while the app runs or is stopped.
export function openWatch({
  path,
  to,
  sendMail,
  clock = Date.now,
  disk = () => diskUsage(dirname(path)),
  log = console.error,
}) {
  const recipient = email(to);
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS counts(
      kind TEXT NOT NULL, hour INTEGER NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(kind,hour));
    CREATE TABLE IF NOT EXISTS marks(kind TEXT PRIMARY KEY, at INTEGER NOT NULL);`);
  const add = (kind, count, time = clock()) =>
    db
      .prepare(
        "INSERT INTO counts VALUES(?,?,?) ON CONFLICT(kind,hour) DO UPDATE SET count=count+excluded.count",
      )
      .run(kind, Math.floor(time / hour), count);
  const total = (kind, from) =>
    db
      .prepare(
        "SELECT COALESCE(SUM(count),0) AS total FROM counts WHERE kind=? AND hour>=?",
      )
      .get(kind, Math.floor(from / hour)).total;
  const mark = (kind, time = clock()) =>
    db
      .prepare(
        "INSERT INTO marks VALUES(?,?) ON CONFLICT(kind) DO UPDATE SET at=excluded.at",
      )
      .run(kind, time);
  const marked = (kind) =>
    db.prepare("SELECT at FROM marks WHERE kind=?").get(kind)?.at ?? null;
  const rested = (kind, duration) => {
    const at = marked(kind);
    return at === null || clock() - at >= duration;
  };
  const send = (subject, text) =>
    sendMail({ to: recipient, subject: `ZWEI server · ${subject}`, text });

  // A full disk prevents writing, but must neither stop nor repeat its own warning.
  function attempt(write) {
    try {
      write();
    } catch (error) {
      log("Server watch could not save", error?.code ?? "unknown");
    }
  }

  // Requests only add to memory. An attacker therefore cannot cause a write per attempt.
  const recent = { login: [], error: [] };
  const unsaved = { login: 0, error: 0 };
  function note(kind, detail) {
    unsaved[kind]++;
    recent[kind].push({ time: clock(), detail });
    if (recent[kind].length > 1000) recent[kind].shift();
  }
  function save() {
    attempt(() => {
      for (const kind of Object.keys(unsaved)) {
        if (!unsaved[kind]) continue;
        add(kind, unsaved[kind]);
        unsaved[kind] = 0;
      }
    });
  }

  // A failed delivery is tried again later instead of being lost.
  const blocked = new Map();
  async function deliver(kind, subject, text) {
    if ((blocked.get(kind) ?? 0) > clock()) return false;
    try {
      await send(subject, text);
    } catch (error) {
      blocked.set(kind, clock() + retry);
      log("Server warning could not be sent", error?.code ?? "unknown");
      return false;
    }
    blocked.set(kind, clock() + pause);
    attempt(() => mark(kind));
    return true;
  }
  async function warn(kind, subject, text) {
    if (await deliver(kind, subject, text)) attempt(() => add("warning", 1));
  }

  function loginText(entries) {
    const sources = new Map();
    for (const { detail } of entries)
      sources.set(detail, (sources.get(detail) ?? 0) + 1);
    const list = [...sources]
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([source, count]) => `- ${source}: ${count}`);
    if (sources.size > 5) list.push(`- ${sources.size - 5} more addresses`);
    return [
      `${entries.length} sign-ins to the app failed within 15 minutes.`,
      `From these network addresses:\n${list.join("\n")}`,
      "ZWEI limits further attempts by itself. If neither of you mistyped a password, make sure that both of you use a long password that you use nowhere else.",
      "You receive this warning at most every 6 hours.",
    ].join("\n\n");
  }
  function errorText(entries) {
    return [
      `${entries.length} requests failed unexpectedly within 15 minutes.`,
      `Latest references:\n${entries
        .slice(-5)
        .map(({ detail }) => `- ${detail}`)
        .join("\n")}`,
      'The server log explains each reference. See "Finding the cause of an error" in docs/DEPLOYMENT.md.',
      "You receive this warning at most every 6 hours.",
    ].join("\n\n");
  }
  function diskText({ percent, free }) {
    return [
      `The disk of the server is ${percent}% full. ${gigabytes(free)} are free.`,
      "When it is full, ZWEI can no longer save anything. Old Docker images and old backups on the server usually take up the most space.",
      "You receive this warning once a day until there is enough space.",
    ].join("\n\n");
  }
  function summaryText(from, { percent, free }) {
    const warnings = total("warning", from);
    const checked = marked("ssh-check");
    return [
      warnings
        ? `${warnings === 1 ? "1 warning was" : `${warnings} warnings were`} sent since ${dayOf(from)}.`
        : `No warnings since ${dayOf(from)}.`,
      [
        `Failed sign-ins to the app: ${total("login", from)}`,
        `Logins to the server by SSH: ${total("ssh", from)}`,
        `Unexpected errors: ${total("error", from)}`,
        `Disk: ${percent}% full, ${gigabytes(free)} free`,
      ].join("\n"),
      ...(checked === null
        ? [
            "SSH logins are not being watched. See docs/DEPLOYMENT.md to set this up.",
          ]
        : clock() - checked > sshSilence
          ? [
              `SSH logins have not been watched since ${moment(checked)}. Check the timer zwei-ssh-watch on the server.`,
            ]
          : []),
      "This summary arrives every Monday. If it is missing, check the server.",
    ].join("\n\n");
  }

  async function check() {
    save();
    const time = clock();
    for (const [kind, subject, text] of [
      ["login", "Many failed sign-ins", loginText],
      ["error", "Repeated errors", errorText],
    ]) {
      recent[kind] = recent[kind].filter((entry) => entry.time > time - window);
      if (recent[kind].length >= limits[kind] && rested(kind, pause))
        await warn(kind, subject, text(recent[kind]));
    }
    const usage = disk();
    if (usage.percent >= diskLimit && rested("disk", diskPause))
      await warn("disk", `Disk ${usage.percent}% full`, diskText(usage));
    const due = lastSummary(time);
    const last = marked("summary");
    // The first summary follows on the next Monday after the start.
    if (last === null) mark("summary");
    else if (last < due) {
      await deliver("summary", "Weekly summary", summaryText(last, usage));
      db.prepare("DELETE FROM counts WHERE hour<?").run(
        Math.floor((time - keep) / hour),
      );
      db.prepare("DELETE FROM marks WHERE kind LIKE 'ssh:%' AND at<?").run(
        time - keep,
      );
    }
  }

  // Reports the first login of a person from one address with one key, then stays quiet
  // about the same combination for 12 hours. Every login counts in the summary.
  async function sshLogins(lines) {
    const logins = parseSshLogins(lines);
    const fresh = new Map();
    for (const login of logins) {
      const kind = `ssh:${login.user}:${login.address}:${login.key ?? login.method}`;
      if (!fresh.has(kind) && rested(kind, sshPause)) fresh.set(kind, login);
    }
    if (fresh.size) {
      await send(
        "New SSH login",
        [
          "Someone logged in to the server:",
          [...fresh.values()]
            .map(
              ({ time, user, address, method, key }) =>
                `- ${moment(time)}: ${user} from ${address} (${key ?? method})`,
            )
            .join("\n"),
          "This is fine if it was you, for example during a deployment. Otherwise open the server console at IONOS, remove the unknown key from ~/.ssh/authorized_keys and change the passwords stored on the server.",
          "Further logins with the same key from the same address are not reported for 12 hours.",
        ].join("\n\n"),
      );
    }
    attempt(() => {
      for (const kind of fresh.keys()) mark(kind);
      if (fresh.size) add("warning", 1);
      for (const login of logins) add("ssh", 1, login.time);
      mark("ssh-check");
    });
    return logins.length;
  }

  let timer = null;
  let running = Promise.resolve();
  const run = () =>
    (running = running
      .then(check)
      .catch((error) =>
        log("Server check failed", error?.code ?? error?.name ?? "unknown"),
      ));
  return {
    failedLogin: (address) => note("login", address),
    error: (reference) => note("error", reference),
    check,
    sshLogins,
    sendTest: () =>
      send(
        "Test",
        "This is a test. Warnings about the ZWEI server arrive at this address.",
      ),
    start() {
      timer = setInterval(run, minute);
      timer.unref();
      run();
    },
    async close() {
      clearInterval(timer);
      await running;
      save();
      db.close();
    },
  };
}
