# ZWEI · Fit together

**Two cities. One team.** A mobile app for couples in long-distance relationships who want to stay active together while following their own personal goals.

## Getting started

Requires Node.js 24+. Nodemailer handles SMTP delivery and Prettier provides reproducible development checks.

```sh
npm ci
npm run check
npm run dev
```

Open **http://127.0.0.1:4173/__qa-mobile.html**. On Windows PowerShell, use `npm.cmd` if script execution is restricted. The local preview uses a temporary database and delivers verification and recovery emails exclusively to the [test inbox](http://127.0.0.1:4173/__qa-mail.html). Sign in with one of the two connected test accounts shown above the phone frame, or create synthetic accounts, open their verification links in the inbox, confirm with the account password, and sign in. Real accounts require the SMTP configuration described in [Deployment](docs/DEPLOYMENT.md).

The preview includes a toolbar for annotating the interface and handing the notes to a coding agent. See [Visual feedback](docs/VISUAL-FEEDBACK.md). It is never part of production.

## iPhone and Android

ZWEI is an installable Progressive Web App with persistent server-side storage. On an iPhone, open the shared HTTPS address in Safari, choose Share → Add to Home Screen, enable Open as Web App if offered, and tap Add. Launch from the ZWEI icon and sign in to your own verified account. Both partners install from the same web address. No App Store submission is required. See the [installation and two-phone test guide](docs/DEPLOYMENT.md#install-on-a-smartphone).

## Production deployment

The private beta is deployed at [zwei-app.de](https://zwei-app.de) on a Linux VPS. Docker Compose provides the Node application, a persistent private SQLite volume, a Caddy HTTPS reverse proxy and health checks. Registration requires a private access code and verified email. Follow the [deployment guide](docs/DEPLOYMENT.md) for startup, verification, backups and updates.

## Interface design

The responsive interface follows the [ZWEI UI and UX guidelines](docs/UI-UX.md), including the Athletic Orange design system, light and dark themes, accessible controls, consistent navigation, and clear feedback.

## Features

- Five mobile tabs: Today, Activity, Nutrition, Plan, and Profile.
- Guided first-run setup for new accounts: weekly active minutes, current and goal weight, a daily calorie limit calculated from the own needs and pace, time zone and pairing. Every step is optional and can be revisited from Profile.
- Device-specific larger text and higher contrast preferences, plus a feed of the day's shared posts on Today.
- Optional estimate of a dish from a photo with your own ChatGPT Plus or Pro plan. See [Meal photos with ChatGPT](docs/CHATGPT.md).
- Recipe suggestions for each person, chosen from the ingredients they like and never with one they dislike, and from their own meals, products and diet. They stay private.
- Shared feed with activities, meals including photos and nutritional values, reached weekly goals, check-ins and messages. Partners answer posts with any emoji or a short reply: tap twice for a heart, or hold a post to choose. Each person decides what to share.
- Weekly view of the calorie goal with average, days within the goal and weight trend, and a slower pace when the goal proves too strict.
- Comparison of the weight with the planned pace every three or four weeks, with a choice between a new calorie limit, more exercise or both.
- Food diary for breakfast, lunch, dinner and snacks with the calories left, protein, carbs and fat, and optional private daily goals. Usual foods are added with one tap, next to about 90 basics with household portions, scanned products and package labels. Meals can be repeated, saved by name, corrected and added for earlier days, or planned up to four weeks ahead with snack ideas for what the plan leaves open. Products are recognized by barcode, saved per account and searchable for German stores using Open Food Facts.
- Live recording of activities with time, distance, pace and a private route map, also when it starts without a connection. Strength, yoga and swimming are timed. Any activity can have photos and a note.
- Personal workout journal with manual entry, editing and filters for the current week and shared/private entries. Optional private weight records.
- Optional import of Apple Watch workouts with a shortcut on the iPhone. See [Workouts from Apple Health](docs/APPLE-HEALTH.md).
- Import of Strava activities from a GPX file with distance, time and private route map, or automatically through Apple Health. See [Activities from Strava](docs/STRAVA.md).
- Two independent accounts, pairing with a time-limited single-use invitation code, and the ability to disconnect.
- Email verification before sign-in, time-limited password recovery via email, and revocation of previous sessions after a password change.
- List of signed-in devices in Profile, where others can be signed out, and an email when a new device signs in.
- Connected days, a team goal that is won when both partners reach their own weekly goal, a weekly review, and an optional reunion date.
- Individual or bulk privacy controls for daily routines shared earlier. A personal weekly goal can be shared explicitly while private activity minutes remain private.
- Optional, exclusively private weight goal and editable profile name and picture.
- Workout dates with templates, weekly repetition, proposals and renewed confirmation after changes, calendar file, and starting or logging the activity directly from the date.
- Time-zone-aware workout date previews with explicitly shared planning time zones, including daylight saving offsets.
- Cooking dates with an optional time, recipe or shopping notes and independent participation. A shared meal can become a cooking date.
- Photos, moods and supportive messages from one share button on Today, and a one-tap nudge, with sending limits.
- Optional notifications when the partner shares something, sends a message or suggests a date. They never show private content.
- Connection recovery that hides private data, reconnects automatically, restores unsaved entries and prevents duplicate saves.
- Privacy controls for revoking activity sharing, keeping weight private, and exporting personal data. Password-confirmed account deletion.

## Server configuration

| Environment variable                   | Default / purpose                                                                                                                                                                       |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HOST`                                 | `127.0.0.1` for local access                                                                                                                                                            |
| `PORT`                                 | `3000`                                                                                                                                                                                  |
| `ZWEI_DB`                              | `data/zwei.sqlite` on a secure, persistent local volume                                                                                                                                 |
| `NODE_ENV`                             | `production` for production use                                                                                                                                                         |
| `ZWEI_ORIGIN`                          | Exact public HTTPS origin in production, e.g. `https://zwei.example.net`                                                                                                                |
| `ZWEI_REGISTRATION_CODE`               | Optional in local development. In production, registration is closed when absent. At least 16 characters in production. Use a long random value distinct from partner invitation codes. |
| `ZWEI_SMTP_HOST`                       | SMTP host for your email service                                                                                                                                                        |
| `ZWEI_SMTP_PORT`                       | `587` with mandatory STARTTLS, or `465` with TLS from the start                                                                                                                         |
| `ZWEI_SMTP_USER`, `ZWEI_SMTP_PASSWORD` | SMTP credentials from a private secret store                                                                                                                                            |
| `ZWEI_MAIL_FROM`                       | Single sender address authorized by the email service                                                                                                                                   |
| `ZWEI_CHATGPT_FILE`                    | Optional private file for ChatGPT connections. Photo estimates are off when absent.                                                                                                     |
| `ZWEI_CHATGPT_MODEL`                   | Optional model for photo estimates. By default the first one OpenAI lists for the account.                                                                                              |
| `ZWEI_PUSH_FILE`                       | Optional private file for the notification key, created on first start. Notifications are off when absent.                                                                              |
| `ZWEI_ALERT_EMAIL`                     | Optional address for warnings about the server and a weekly summary. Off when absent.                                                                                                   |
| `ZWEI_WATCH_DB`                        | Optional private file with the counters for these warnings. Required for them, and set by the supplied Compose configuration.                                                           |
| `ZWEI_TRUST_PROXY`                     | Optional, set to `1` only behind a trusted reverse proxy that overwrites `X-Zwei-Client-IP` and keeps the Node port private. The supplied Compose configuration handles this.           |

The public origin must use TLS. Keep the internal Node port private and accessible only to the reverse proxy or host. Production requires an explicit persistent database path and configured SMTP delivery. See [Deployment](docs/DEPLOYMENT.md).

## Project structure

```text
server/       HTTP API, authentication, database and domain logic, integration tests
web/          Mobile UI, API client, domain calculations, install manifest, static assets
scripts/      Syntax checks, isolated mobile QA, SQLite backup, release packaging
tests/        Additional automated tests, browser flows in tests/browser
docs/         Architecture, API contract, operations, product reference, QA results
```

`npm run check` checks formatting and JavaScript syntax and runs automated tests. `npm run test:browser` plays the main flows of two people on two phones in a real browser. Install it once with `npx playwright install chromium`, or set `ZWEI_BROWSER=webkit` for the engine of the iPhone after installing `webkit`. GitHub Actions runs both. `npm run dev` starts the disposable local QA server with a mobile preview and test inbox. The production server, `npm start`, requires a valid origin and SMTP configuration. See the deployment guide for `npm run backup --`. `npm run package` creates a ZIP archive with a SHA-256 manifest (Linux/macOS with zip/unzip).

## License

[MIT](LICENSE). The barcode reader in `web/vendor` is part of ZXing under the [Apache License 2.0](web/vendor/barcode.LICENSE), and the emoji list comes from Emojibase under the [MIT License](web/vendor/emojis.LICENSE). The photos in `web/recipe-photos` are by the people named in `web/recipe-photos.mjs` and keep their license, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).

## Status and limitations

Private beta. The app does not provide medical advice, an app store release, or certification. HealthKit/Health Connect synchronization and fully offline synchronization are future extensions. Production use requires physical-device testing, reachable HTTPS hosting, a configured and tested SMTP service, a protected database, access controls, and an independent security review.

The QA results for the original delivered release are recorded in [QA results](docs/QA-RESULTS.md).
