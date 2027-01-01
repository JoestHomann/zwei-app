// Sends warnings about the server itself. See "Warnings by email" in docs/DEPLOYMENT.md.
import { createSmtpMailer } from "../server/mail.mjs";
import { openWatch } from "../server/watch.mjs";

async function input() {
  let lines = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) lines += chunk;
  return lines;
}

const command = process.argv[2];
if (!["ssh", "test"].includes(command)) {
  console.error("Usage: node scripts/server-watch.mjs ssh|test");
  process.exit(1);
}
if (!process.env.ZWEI_ALERT_EMAIL || !process.env.ZWEI_WATCH_DB) {
  console.error("Set ZWEI_ALERT_EMAIL to receive warnings.");
  process.exit(1);
}
try {
  process.umask(0o077);
  const watch = openWatch({
    path: process.env.ZWEI_WATCH_DB,
    to: process.env.ZWEI_ALERT_EMAIL,
    sendMail: createSmtpMailer(process.env),
  });
  try {
    if (command === "test") {
      await watch.sendTest();
      console.log("The test email was sent.");
    } else await watch.sshLogins(await input());
  } finally {
    await watch.close();
  }
} catch (error) {
  // The message can contain addresses.
  console.error("The warning could not be sent.", error?.code ?? "unknown");
  process.exitCode = 1;
}
