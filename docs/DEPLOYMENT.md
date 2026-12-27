# Installation and private hosting

## Try it locally

Install Node.js 24 or newer. On Windows PowerShell, use `npm.cmd` if script execution is restricted. In the directory containing `package.json`:

```sh
npm ci
npm run check
npm run dev
```

Open http://127.0.0.1:4173/__qa-mobile.html (or the configured port). The synthetic test inbox at http://127.0.0.1:4173/__qa-mail.html displays local verification and recovery emails. It sends no external emails and is available only in the local QA server with a disposable database. Create two separate test accounts, for example in normal and private browser windows. Each real partner uses their own account and device.

## Connect from different cities

Both partners need access to the same server. Use a private host with a stable HTTPS domain, controlled account registration, and a private persistent data directory. Keep port 3000 private and use HTTPS for health data. A TLS reverse proxy should forward the public HTTPS origin to the local Node process. Example for an existing private Linux host (use your own domain and replace the placeholders):

```sh
export NODE_ENV=production
export HOST=127.0.0.1
export PORT=3000
export ZWEI_ORIGIN=https://zwei.example.net
export ZWEI_DB=/private/persistent/path/zwei.sqlite
# Load from a private secret store; at least 16 characters.
export ZWEI_REGISTRATION_CODE='<long-random-private-code>'
export ZWEI_SMTP_HOST=smtp.example.net
export ZWEI_SMTP_PORT=587
export ZWEI_SMTP_USER='<smtp-user>'
export ZWEI_SMTP_PASSWORD='<from-secret-store>'
export ZWEI_MAIL_FROM='zwei@example.net'
npm ci --omit=dev
npm start
```

Example Caddy configuration (live testing pending):

```caddyfile
zwei.example.net {
  reverse_proxy 127.0.0.1:3000
}
```

After creating and confirming your two accounts, remove `ZWEI_REGISTRATION_CODE` and restart the server to close registration. Keep SMTP configured for email verification and password recovery. See the README and API contract for further settings. Use a single process per database file. Public deployment and a hosting subscription have yet to be provisioned.

## Email delivery and existing accounts

- The SMTP service must authorize the configured sender address. Port 587 requires STARTTLS and port 465 uses TLS directly. Certificate verification is enabled. Keep SMTP credentials exclusively in the host's secret store.
- `ZWEI_ORIGIN` is the actual public HTTPS address used to generate all account links. After setting up the service, use your own test account to verify email confirmation, password recovery, and delivery of the password change notification.
- On the first startup after the email verification update, existing accounts are migrated as unverified, and old sessions are terminated. All personal data and pairings are preserved. The next sign-in with the existing password initiates email verification. Automatic password recovery requires a previously verified address. Create a backup before the first startup.
- An SMTP delivery failure produces a generic server message without the address or token. If delivery fails, check the SMTP configuration and mail service. Users may retry within the sending limits. Unused links expire automatically.

## Install on a smartphone

- iPhone: open the HTTPS URL in Safari, tap Share → Add to Home Screen, and then launch from the icon.
- Android: open the HTTPS URL in Chrome, then Menu → Install app or Add to Home Screen.
- Sign in with independent accounts, generate an invitation code in Profile, and share it manually with your partner.

Home-screen installation is a PWA installation. Separate physical-device acceptance testing is needed, especially for mobile Safari inputs, secure sessions, home-screen behavior, keyboard, safe areas, network outages, and local time.

## Backups

Keep the database directory on regularly backed up, encrypted storage accessible only to the server user. Create the target directory securely beforehand. Use the supplied backup command to create a consistent, separate SQLite snapshot with no overwrite:

```sh
npm run backup -- backup /path/to/live.sqlite /private/backup-2026-12-27.sqlite
npm run backup -- verify /private/backup-2026-12-27.sqlite
```

Restore by first starting an isolated test server with a **copy** of the snapshot and verifying its integrity and account access. For a live restore, stop the server, safely retain the original database and any sidecar files, move the tested snapshot into a new data directory, and restart deliberately. Encrypt backups, restrict access, and delete old copies according to an agreed retention policy. Backup archives are private.
