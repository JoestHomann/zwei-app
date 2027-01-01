import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { createApp } from "../server/index.mjs";
import { diskUsage, openWatch, parseSshLogins } from "../server/watch.mjs";

const minute = 60000;
const hour = 60 * minute;
const day = 24 * hour;
const to = "admin@example.invalid";
const roomy = { percent: 40, free: 50e9 };

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), "zwei-watch-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function setup(t, options = {}) {
  const mail = [];
  const logged = [];
  const state = {
    now: Date.parse("2027-01-06T12:00:00Z"),
    disk: roomy,
    offline: false,
  };
  const path = options.path ?? join(folder(t), "watch.sqlite");
  const open = () =>
    openWatch({
      path,
      to,
      clock: () => state.now,
      disk: () => state.disk,
      log: (...parts) => logged.push(parts.join(" ")),
      sendMail: async (message) => {
        if (state.offline)
          throw Object.assign(new Error(), { code: "ESOCKET" });
        mail.push(message);
      },
    });
  return { watch: open(), open, mail, state, logged };
}
const ssh = (time, { address = "192.0.2.7", key = "SHA256:abc" } = {}) =>
  `${time / 1000}.123456 zwei sshd[71]: Accepted publickey for root from ${address} port 50222 ssh2: ED25519 ${key}\n`;

test("many failed sign-ins cause one warning every six hours", async (t) => {
  const { watch, mail, state } = setup(t);
  t.after(() => watch.close());
  const attempts = (count) => {
    for (let i = 0; i < count; i++) watch.failedLogin("192.0.2.9");
  };
  attempts(9);
  await watch.check();
  assert.equal(mail.length, 0);
  state.now += 16 * minute;
  attempts(9);
  await watch.check();
  assert.equal(mail.length, 0, "older attempts no longer count");
  attempts(1);
  await watch.check();
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, to);
  assert.match(mail[0].subject, /Many failed sign-ins/);
  assert.match(mail[0].text, /192\.0\.2\.9: 10/);
  state.now += hour;
  attempts(50);
  await watch.check();
  assert.equal(mail.length, 1);
  state.now += 6 * hour;
  attempts(10);
  await watch.check();
  assert.equal(mail.length, 2);
});

test("repeated errors and a full disk are reported, also after a restart only once", async (t) => {
  const { watch, open, mail, state } = setup(t);
  for (let i = 0; i < 5; i++) watch.error(`0000000${i}`);
  state.disk = { percent: 85, free: 9e9 };
  await watch.check();
  assert.deepEqual(
    mail.map(({ subject }) => subject),
    ["ZWEI server · Repeated errors", "ZWEI server · Disk 85% full"],
  );
  assert.match(mail[0].text, /00000004/);
  assert.match(mail[1].text, /9\.0 GB/);
  await watch.close();
  const restarted = open();
  t.after(() => restarted.close());
  await restarted.check();
  assert.equal(mail.length, 2);
  state.now += day;
  await restarted.check();
  assert.equal(mail.length, 3);
});

test("a warning that could not be delivered follows later", async (t) => {
  const { watch, mail, state, logged } = setup(t);
  t.after(() => watch.close());
  state.disk = { percent: 97, free: 1e9 };
  state.offline = true;
  await watch.check();
  await watch.check();
  assert.deepEqual(logged, ["Server warning could not be sent ESOCKET"]);
  state.offline = false;
  state.now += 16 * minute;
  await watch.check();
  assert.equal(mail.length, 1);
});

test("a summary arrives once every Monday with the numbers of the week", async (t) => {
  const { watch, mail, state } = setup(t);
  t.after(() => watch.close());
  await watch.check();
  for (let i = 0; i < 3; i++) watch.failedLogin("192.0.2.9");
  await watch.sshLogins(ssh(state.now));
  mail.length = 0;
  state.now = Date.parse("2027-01-11T06:59:00Z");
  await watch.check();
  assert.equal(mail.length, 0);
  state.now += minute;
  await watch.sshLogins("");
  await watch.check();
  await watch.check();
  assert.equal(mail.length, 1);
  assert.match(mail[0].subject, /Weekly summary/);
  assert.match(mail[0].text, /1 warning was sent since 6 Jan 2027/);
  assert.match(mail[0].text, /Failed sign-ins to the app: 3\n/);
  assert.match(mail[0].text, /by SSH: 1\n/);
  assert.match(mail[0].text, /40% full, 50\.0 GB free/);
  assert.doesNotMatch(mail[0].text, /watched/);
  state.now += 7 * day;
  await watch.check();
  assert.equal(mail.length, 2);
  assert.match(mail[1].text, /No warnings since 11 Jan 2027/);
  assert.match(mail[1].text, /not been watched since 11 Jan 2027/);
});

test("an SSH login is reported once per address and key in twelve hours", async (t) => {
  const { watch, mail, state } = setup(t);
  t.after(() => watch.close());
  await watch.sshLogins(ssh(state.now) + ssh(state.now));
  assert.equal(mail.length, 1);
  assert.match(
    mail[0].text,
    /6 Jan 2027, 13:00: root from 192\.0\.2\.7 \(SHA256:abc\)/,
  );
  await watch.sshLogins(ssh(state.now));
  assert.equal(mail.length, 1);
  await watch.sshLogins(ssh(state.now, { key: "SHA256:other" }));
  await watch.sshLogins(ssh(state.now, { address: "2001:db8::1" }));
  assert.equal(mail.length, 3);
  state.now += 12 * hour;
  state.offline = true;
  await assert.rejects(watch.sshLogins(ssh(state.now)));
  state.offline = false;
  await watch.sshLogins(ssh(state.now));
  assert.equal(mail.length, 4);
});

test("only accepted logins of the SSH service are read from the journal", () => {
  const logins = parseSshLogins(
    [
      "1798830000.1 zwei sshd-session[7]: Accepted password for anna from 192.0.2.1 port 5 ssh2",
      "1798830000.1 zwei sshd[7]: Invalid user : Accepted publickey for root from 192.0.2.1 port 5 ssh2",
      "1798830000.1 zwei sshd[7]: Connection closed by 192.0.2.1 port 5",
      "",
    ].join("\n"),
  );
  assert.deepEqual(logins, [
    {
      time: 1798830000000,
      method: "password",
      user: "anna",
      address: "192.0.2.1",
      key: undefined,
    },
  ]);
});

test("the disk usage of the server is readable", (t) => {
  const { percent, free } = diskUsage(folder(t));
  assert.ok(percent >= 0 && percent <= 100);
  assert.ok(free >= 0);
});

test("the app reports failed sign-ins and unexpected errors only", async (t) => {
  const origin = "https://zwei.example.invalid";
  const seen = [];
  const server = createApp({
    dbPath: ":memory:",
    origin,
    sendMail: () => {},
    watch: {
      failedLogin: (address) => seen.push(address),
      error: () => seen.push("error"),
      close: async () => seen.push("closed"),
    },
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const post = async (path, body) => {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api${path}`,
      {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    await response.arrayBuffer();
    return response.status;
  };
  const login = { email: "a@example.invalid", password: "wrong-password" };
  assert.equal(await post("/login", login), 401);
  assert.equal(await post("/login", {}), 400);
  assert.equal(await post("/meals", {}), 401);
  assert.deepEqual(seen, ["127.0.0.1"]);
  for (let i = 0; i < 18; i++) await post("/login", {});
  assert.equal(await post("/login", login), 429);
  assert.deepEqual(seen, ["127.0.0.1", "127.0.0.1"]);
  await new Promise((done) => server.close(done));
  assert.equal(seen.at(-1), "closed");
});

test(
  "the host script passes on new logins and repeats them after a failure",
  { skip: process.platform === "win32" },
  (t) => {
    const dir = folder(t);
    const bin = join(dir, "bin");
    const state = join(dir, "state");
    mkdirSync(bin);
    mkdirSync(state);
    const command = (name, content) => {
      writeFileSync(join(bin, name), `#!/bin/sh\n${content}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    command("journalctl", `echo "$@" >> "${dir}/journal"; cat "${dir}/lines"`);
    command(
      "docker",
      `case "$*" in
        *" ps "*) cat "${dir}/running" ;;
        *) echo "$@" >> "${dir}/calls"; cat >> "${dir}/received"; [ ! -e "${dir}/fail" ] ;;
      esac`,
    );
    const write = (name, text) => writeFileSync(join(dir, name), text);
    const read = (name) =>
      existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : "";
    const run = () =>
      spawnSync("sh", [resolve("deploy/ssh-watch.sh")], {
        env: {
          PATH: bin + delimiter + process.env.PATH,
          STATE_DIRECTORY: state,
        },
        encoding: "utf8",
      }).status;
    write("lines", "");
    write("running", "abc\n");
    assert.equal(run(), 0);
    assert.match(read("calls"), /exec -T app node scripts\/server-watch\.mjs/);
    assert.equal(run(), 0);
    assert.equal(
      read("calls").split("\n").length,
      2,
      "quiet minutes stay idle",
    );

    const entry = ssh(1798830000000);
    write("lines", "1798830000.1 zwei sshd[7]: Connection closed\n" + entry);
    write("fail", "");
    writeFileSync(join(state, "since"), "1000\n");
    assert.notEqual(run(), 0);
    assert.equal(readFileSync(join(state, "since"), "utf8"), "1000\n");
    rmSync(join(dir, "fail"));
    write("running", "");
    write("received", "");
    assert.equal(run(), 0);
    assert.match(read("journal").split("\n").at(-2), /--since=@1000 /);
    assert.match(read("calls"), /run --rm --no-deps -T app node/);
    assert.equal(read("received"), entry);
    assert.notEqual(readFileSync(join(state, "since"), "utf8"), "1000\n");
  },
);
