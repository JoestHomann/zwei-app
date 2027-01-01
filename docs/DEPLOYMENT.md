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

Both partners need access to the same server. ZWEI is a Progressive Web App (PWA) served from a stable HTTPS address. A small Linux VPS with Docker and Docker Compose is sufficient for the two-person private beta. An existing Linux server is also suitable if it is continuously reachable. The deployment requires a public DNS name pointed at the server, persistent storage, outbound SMTP access, and an authenticated email service with a verified sender.

## Private beta deployment

The private beta is available at [https://zwei-app.de](https://zwei-app.de), hosted on an IONOS Ubuntu VPS with DNS managed by netcup and transactional email provided by Brevo. The deployment directory is `/opt/zwei`. The deployed release is exported from the merged `main` branch with `git archive`; `.release-commit` records its exact commit SHA. The server does not need a GitHub access token. Keep `.env.production` and database backups private on the host. Brevo SMTP access is restricted to the VPS's authorized IP address.

For subsequent releases, verify a database backup, export the latest merged commit with `git archive`, and securely transfer and extract the archive into the deployment directory. Preserve `.env.production` and the Compose volumes. Update `.release-commit`, rebuild the stack with the commands under [Updates](#updates), and re-run the production and SMTP checks below. Review any removed files between releases so stale files do not remain in the deployed source tree.

## Recommended deployment with Docker and Caddy

The repository includes `Dockerfile`, `compose.yaml` and `deploy/Caddyfile`. The app runs as an unprivileged user with a read-only container filesystem and a writable SQLite volume. Caddy is the only internet-facing service and obtains and renews publicly trusted TLS certificates. Its certificate storage and the app's database persist across container replacement. Follow the [Caddy HTTPS requirements](https://caddyserver.com/docs/automatic-https) and [Docker volume documentation](https://docs.docker.com/engine/storage/volumes/).

1. Prepare a Linux host with Docker Engine and the Compose plugin. Configure a DNS A record for the host name (and an AAAA record only if IPv6 is working). Allow inbound TCP ports 80 and 443 and optionally UDP 443 for HTTP/3. Keep the application port 3000 private. Allow the host to reach your SMTP provider on its configured TLS port.
2. Clone this private repository on the host using an authorized GitHub connection. Check out `main` and prepare a private environment file from the template.

   ```sh
   git switch main
   git pull --ff-only origin main
   umask 077
   cp deploy/production.env.example .env.production
   chmod 600 .env.production
   openssl rand -hex 24
   ```

   Fill in `.env.production` on the host with your real domain, the generated registration access code, and SMTP settings. Keep the code and credentials private. Set `ZWEI_DOMAIN` to the host name only, without `https://`, a path or a trailing slash. The Compose stack derives `ZWEI_ORIGIN` from this name. The `.env.production` file is ignored by Git and excluded from the build context.

3. Validate the configuration and start the services.

   ```sh
   docker compose --env-file .env.production config --quiet
   docker compose --env-file .env.production up -d --build --wait
   docker compose --env-file .env.production ps
   docker compose --env-file .env.production exec -T app node scripts/verify-deployment.mjs --internal
   docker compose --env-file .env.production exec -T app node scripts/verify-smtp.mjs
   ```

   The internal check verifies the app shell, installable manifest, icons, production headers and protected endpoints. The SMTP check verifies the connection and authentication without sending an email. On your development machine, verify the public TLS endpoint after DNS and certificate issuance, using the real address.

   ```sh
   npm run deploy:verify -- https://zwei.example.net
   ```

   This check requires a valid TLS certificate. If the endpoint is unavailable, inspect the service status and Caddy logs with `docker compose --env-file .env.production logs --tail=100 app caddy`. The application health endpoint is `/api/health`. Keep the app container private so Caddy's overwritten `X-Zwei-Client-IP` header can be trusted for per-client authentication rate limiting.

4. Open the public HTTPS app on each phone. Register two independent accounts using the private registration code, verify both email addresses and sign in. Send a partner invitation from Profile and enter it on the other phone. Check that shared minutes appear on both phones and private entries remain private.
5. After creating and verifying the two accounts, make `ZWEI_REGISTRATION_CODE` blank in `.env.production` and apply the configuration with `docker compose --env-file .env.production up -d --wait`. Re-run the public verification command, which should report that registration is closed. Keep SMTP configured for recovery.

### Updates

Create and verify a database backup before pulling a newer release. Then run these commands from the deployment directory. The two `pull` steps fetch security updates for Node.js and Caddy, which a plain rebuild does not.

```sh
git pull --ff-only origin main
docker compose --env-file .env.production build --pull app
docker compose --env-file .env.production pull caddy
docker compose --env-file .env.production up -d --wait
```

Re-run both deployment checks. Open home-screen apps detect the new release within five minutes or when they return to the foreground, and offer **Update now**. Apps last loaded from a release without this feature must be closed and reopened once. The named volumes retain accounts, data and Caddy certificates. Do not remove the deployment volumes during normal updates or shutdown.

### Finding the cause of an error

When something fails unexpectedly, ZWEI shows a reference such as `4f2a9c1b`. The server writes one line with the same reference, the function that failed, the kind of error, the place in the code and the app version:

```sh
docker compose --env-file .env.production logs --timestamps --since 24h app | grep "Request failed"
```

```text
Request failed {"reference":"4f2a9c1b","request":"POST /api/weights","status":500,"cause":"Error ERR_SQLITE_ERROR 1","at":"store.mjs:312","version":"de0ad38fae6f"}
```

Outages of a connected service, such as the product search, appear with status 503. The line never contains accounts, IDs, entered values or the message of an error, because that message can repeat them. Requests that were rejected as invalid or whose connection was lost are not logged.

### Warnings by email

Set `ZWEI_ALERT_EMAIL` in `.env.production` to the address of the person who runs the server. ZWEI then sends, through the configured SMTP service:

| Warning              | When                                                   | At most                                             |
| -------------------- | ------------------------------------------------------ | --------------------------------------------------- |
| New SSH login        | Someone logs in to the server                          | Once in 12 hours for the same user, address and key |
| Many failed sign-ins | 10 failed or blocked sign-ins to the app in 15 minutes | Every 6 hours                                       |
| Repeated errors      | 5 unexpected errors in 15 minutes                      | Every 6 hours                                       |
| Disk almost full     | 85% of the disk is used                                | Once a day                                          |
| Weekly summary       | Every Monday morning, also when nothing happened       | Once a week. If it is missing, something is wrong.  |

Apply the setting and send a test:

```sh
docker compose --env-file .env.production up -d --wait
docker compose --env-file .env.production exec -T app node scripts/server-watch.mjs test
```

The app cannot see SSH logins, because it runs in a container. A systemd timer on the host reads them from the journal every minute. Install it once as root, and again when one of the two unit files changes. They expect the deployment in `/opt/zwei`:

```sh
cp deploy/zwei-ssh-watch.service deploy/zwei-ssh-watch.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now zwei-ssh-watch.timer
systemctl start zwei-ssh-watch.service
journalctl -u zwei-ssh-watch.service --since -5min
```

It does not change the SSH service, so it cannot lock anyone out. To turn it off, run `systemctl disable --now zwei-ssh-watch.timer`. If a warning cannot be delivered, it is tried again. The weekly summary says so when the SSH check has stopped.

These warnings have limits. They cannot report that the whole server is down, and someone with root access can turn them off.

`/data/watch.sqlite` holds hourly counters and, for up to 35 days, the address and key fingerprint of each SSH login. It contains no accounts or health data and is not part of the database backup.

## Alternative direct Node deployment

For an existing Linux host with its own process manager and TLS reverse proxy, use the same production environment settings. Bind Node to loopback and configure the persistent database path. Example with placeholders:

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

Example Caddy configuration for a directly managed Node process:

```caddyfile
zwei.example.net {
  reverse_proxy 127.0.0.1:3000
}
```

Use a persistent service manager so the application restarts after outages and host reboots. After confirming the two accounts, remove `ZWEI_REGISTRATION_CODE` and restart the server to close registration. Keep SMTP configured for email verification and password recovery. Use a single process per database file. For a managed container host, configure its persistent disk at `/data`, run the same Dockerfile, and set `ZWEI_ORIGIN` to the exact HTTPS URL assigned to the app. A trusted-proxy rate-limit setting is opt-in and should only be enabled when the proxy overwrites the dedicated client IP header and the Node port is private.

## Email delivery and existing accounts

- The SMTP service must authorize the configured sender address. Port 587 requires STARTTLS and port 465 uses TLS directly. Certificate verification is enabled. Keep SMTP credentials exclusively in the host's secret store.
- `ZWEI_ORIGIN` is the actual public HTTPS address used to generate all account links. After setting up the service, use your own test account to verify email confirmation, password recovery, and delivery of the password change notification.
- On the first startup after the email verification update, existing accounts are migrated as unverified, and old sessions are terminated. All personal data and pairings are preserved. The next sign-in with the existing password initiates email verification. Automatic password recovery requires a previously verified address. Create a backup before the first startup.
- An SMTP delivery failure produces a generic server message without the address or token. If delivery fails, check the SMTP configuration and mail service. Users may retry within the sending limits. Unused links expire automatically.

## Install on a smartphone

- iPhone: open the same HTTPS URL in Safari on both iPhones. Tap Share (in the Page Menu on some Safari versions), then Add to Home Screen. If necessary, find it under Edit Actions. Enable Open as Web App if offered, then tap Add. Launch ZWEI from the new home-screen icon. No Apple Developer account or App Store submission is required. See [Apple's iPhone installation guide](https://support.apple.com/en-us/guide/iphone/iphea86e5236/ios).
- Android: open the HTTPS URL in Chrome, then Menu → Install app or Add to Home Screen.
- Use separate verified accounts. Email verification and recovery links may open in Safari instead of the installed app; after completing the link, return to the ZWEI icon and sign in there. Keep me signed in on this device is on by default and resumes the verified session after closing the app; turn it off on a shared device. A session ends after 30 days without use. Browser storage clearing, cookie expiration and password recovery require a new sign-in.
- Generate the partner invitation code in Profile and share it manually with the other account. Both phones use the same server address, even on different Wi-Fi or mobile networks.

### Two-phone acceptance test

Run the smoke test with synthetic data before entering actual personal information. On two physical iPhones:

1. Install ZWEI and verify each email. Check the icon, app name, standalone layout, portrait and landscape safe areas, and keyboard when editing forms.
2. Sign in with independent accounts, leave Keep me signed in on this device on, close the web apps and relaunch from the icons. Verify that sign-out and a password reset require a new sign-in.
3. Connect the pair and use two different networks. Share a workout and routine, refresh the other phone, and verify shared totals. Add a private workout, weight and nutrition calculation; confirm they are private. Test unsharing and changing a workout date.
4. Switch to airplane mode. Private information should be hidden when the connection is lost. Enter an activity before disconnecting, then reconnect and verify that the authenticated view and the unsaved entry return. Share an invitation code and a data export through the share sheet. Check larger text and contrast and make sure all navigation and inputs remain usable.
5. Verify real SMTP delivery and recovery, restore a backup into an isolated test instance, and close registration before the private beta begins.

The initial public deployment passed the production endpoint, PWA metadata, SMTP connection and authentication, and SQLite backup integrity checks. Physical iPhone acceptance testing, actual message delivery through the two accounts, and an isolated restore test remain pending.

Notifications need no account with another service. The Compose setup keeps their key in `/data/push.json`. The server must be able to reach `web.push.apple.com`, `fcm.googleapis.com`, `updates.push.services.mozilla.com` and `*.notify.windows.com` over HTTPS.

## Backups

Keep the database directory on regularly backed up, encrypted storage accessible only to the server user. Create the target directory securely beforehand. Use the supplied backup command to create a consistent, separate SQLite snapshot with no overwrite:

For the Docker deployment, create a snapshot inside the private data volume and copy it to a protected host directory. Copy an encrypted backup off the server as well.

```sh
umask 077
backup_name="zwei-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
mkdir -p "$HOME/zwei-backups"
chmod 700 "$HOME/zwei-backups"
docker compose --env-file .env.production exec -T app node scripts/backup.mjs backup /data/zwei.sqlite "/data/$backup_name"
docker compose --env-file .env.production exec -T app node scripts/backup.mjs verify "/data/$backup_name"
docker compose --env-file .env.production cp "app:/data/$backup_name" "$HOME/zwei-backups/$backup_name"
chmod 600 "$HOME/zwei-backups/$backup_name"
# Keep only the protected copy, not a second one next to the live database.
docker compose --env-file .env.production exec -T app rm "/data/$backup_name"
```

For a direct Node deployment, use the following commands:

```sh
npm run backup -- backup /path/to/live.sqlite /private/backup-2026-12-27.sqlite
npm run backup -- verify /private/backup-2026-12-27.sqlite
```

Restore by first starting an isolated test server with a **copy** of the snapshot and verifying its integrity and account access. For a live restore, stop the server, safely retain the original database and any sidecar files, move the tested snapshot into a new data directory, and restart deliberately. Encrypt backups, restrict access, and delete old copies according to an agreed retention policy. Backup archives are private.
