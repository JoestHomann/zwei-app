import { verifySmtp } from "../server/mail.mjs";

try {
  await verifySmtp(process.env);
  console.log("SMTP connection and authentication verified.");
} catch {
  console.error(
    "SMTP verification failed. Check the provider settings, credentials and TLS connectivity.",
  );
  process.exitCode = 1;
}
