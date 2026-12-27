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
      subject: "ZWEI · Dein Passwort wurde geändert",
      text: "Das Passwort deines ZWEI-Kontos wurde geändert. Alle bisherigen Sitzungen wurden beendet. Falls du die Änderung nicht veranlasst hast, fordere auf der ZWEI-Anmeldeseite einen neuen Wiederherstellungslink an.",
    };
  const verify = purpose === "verify";
  const link = `${origin}/#${verify ? "verify" : "reset"}=${token}`;
  return {
    to,
    subject: verify
      ? "ZWEI · Bestätige deine E-Mail-Adresse"
      : "ZWEI · Passwort zurücksetzen",
    text: verify
      ? `Bestätige deine E-Mail-Adresse für ZWEI mit deinem bisherigen Passwort. Der Link ist 24 Stunden gültig.\n\n${link}\n\nFalls du kein Konto angelegt oder keinen Link angefordert hast, kannst du diese E-Mail ignorieren.`
      : `Mit diesem Link kannst du ein neues Passwort für ZWEI vergeben. Er ist 30 Minuten gültig.\n\n${link}\n\nFalls du die Anfrage nicht gestellt hast, ignoriere diese E-Mail. Dein Konto bleibt unverändert.`,
    link,
  };
}

export function createSmtpMailer(env) {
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
