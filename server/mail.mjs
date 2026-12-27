import nodemailer from "nodemailer";
import { email } from "./validation.mjs";

export function trustedMailOrigin(value, production = false) {
  if (typeof value !== "string")
    throw new Error("Configure the exact ZWEI_ORIGIN for account email links");
  const url = new URL(value);
  const localHttp =
    !production &&
    url.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (value !== url.origin || (url.protocol !== "https:" && !localHttp))
    throw new Error(
      "Account mail requires an exact HTTPS origin (loopback HTTP for local QA only)",
    );
  return url.origin;
}

export function accountMessage(origin, delivery) {
  const { purpose, to, token } = delivery;
  if (purpose === "password-changed")
    return {
      to,
      subject: "ZWEI · Your password has changed",
      text: "Your ZWEI account password has been changed. All previous sessions have ended. If you did not make this change, request a new recovery link from the ZWEI sign-in page.",
    };
  const verify = purpose === "verify";
  const link = `${origin}/#${verify ? "verify" : "reset"}=${token}`;
  return {
    to,
    subject: verify
      ? "ZWEI · Verify your email address"
      : "ZWEI · Reset your password",
    text: verify
      ? `Verify your email address for ZWEI using your existing password. The link is valid for 24 hours.\n\n${link}\n\nIf you did not create an account or request this link, you can ignore this email.`
      : `Use this link to set a new password for ZWEI. It is valid for 30 minutes.\n\n${link}\n\nIf you did not request this, you can ignore this email. Your account will remain unchanged.`,
    link,
  };
}

function smtpTransport(env) {
  const host = env.ZWEI_SMTP_HOST;
  const port = Number(env.ZWEI_SMTP_PORT ?? "587");
  const user = env.ZWEI_SMTP_USER;
  const pass = env.ZWEI_SMTP_PASSWORD;
  if (
    !host ||
    !user ||
    !pass ||
    !env.ZWEI_MAIL_FROM ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new Error(
      "Configure ZWEI_SMTP_HOST, ZWEI_SMTP_USER, ZWEI_SMTP_PASSWORD and ZWEI_MAIL_FROM before starting the mail-enabled server. For local testing use npm run dev.",
    );
  const from = email(env.ZWEI_MAIL_FROM);
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return { transport, from };
}
export function createSmtpMailer(env) {
  const { transport, from } = smtpTransport(env);
  return (message) =>
    transport.sendMail({
      from: { name: "ZWEI", address: from },
      to: { name: "", address: message.to },
      envelope: { from, to: [message.to] },
      subject: message.subject,
      text: message.text,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
}
export async function verifySmtp(env) {
  const { transport } = smtpTransport(env);
  try {
    await transport.verify();
  } finally {
    transport.close();
  }
}
