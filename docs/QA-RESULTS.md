# QA — ZWEI v0.1.0 (27 December 2026)

During the previous acceptance test, the original locally tested Expo/Express implementation disappeared from its temporary working directory. The available backup could not recover it. The architecture was rebuilt as a mobile PWA using Node and SQLite. The results below apply to the implementation shipped in that release archive.

## Live Chromium browser acceptance test

Real application and HTTP API, temporary database, two separate synthetic accounts, and mobile widths of 320, 390, and 430 CSS pixels. No personal health data was used.

- Sign-in, account switching, time-limited invitation, and pairing.
- Account A: 18 private activity minutes and 88.5 kg private. Account B: 37 shared minutes, then 13 private minutes. A sees 18 personal minutes, B sees 50 personal minutes, and **both see 37 shared minutes**. B cannot see A's weight.
- Eight-week chart with exactly 37 minutes in the current week and an accessible text alternative.
- Workout date creation, acceptance, readiness, and independent completion by both accounts. Local countdown start/pause/reset. No automatic activity credit.
- Cooking date with a shared shopping note. A and B independently mark their participation as cooked, and both statuses are visible. An encouragement appears in the other account.
- Live views at 320/390/430 px. Status badge issue at 320 px fixed as a regression.
- Second full live test: private routine, explicit sharing of two different routines; joint goal shows 1 of 3 and a connected-today status. Revoking sharing immediately reduces it to 0 of 3. The personal 100-minute goal appears only in the owner's account.
- Phone walk template, proposed at 18:00 for 20 min., acceptance, change to 19:30 for 30 min., renewed confirmation by the other person, countdown 30:00. Calendar entry downloaded as an ICS file in the actual browser with UTC 18:30–19:00 and no participants. Own JSON export downloaded and checked for private own data.
- Account deletion with an incorrect password rejected in the browser; correct deletion succeeded. The surviving account was unchanged and the former shared routine became private.

## Automated tests

`npm run check` runs syntax checks and the Node test runner. Real HTTP integration tests with newly created databases cover authentication, sessions, pairing, private/shared data, export, sharing and revocation, account deletion, production policies, foreign origins, and invalid input. Additional tests cover time/progress logic and backup snapshots. All 15 automated tests passed (including several extensive HTTP scenarios), with a growth test for over 500 entries and migration and backup tests. Formatting and syntax checks passed.

## Pending verification

Physical iPhone/Android installation, real mobile Safari, operation behind a production TLS reverse proxy, public remote access, and sustained high-load operation. An app store binary is outside this release. Native Expo bundle tests of the lost implementation are outside the QA results for this PWA.

## MVP completion checks

- New-account setup can be dismissed and reopened from Profile. Optional choices remain available after dismissal.
- Time-zone sharing is private by default, is scoped to the current pair, and is revoked on disconnect. The scheduling preview and saved workout date display Europe/Berlin and Pacific/Honolulu times with UTC offsets. Rescheduling updates both displays, and existing instants are preserved during repeated daylight saving hours.
- Larger text and higher contrast preferences persist on the device after reload. All five signed-in views were checked at a 320 CSS pixel mobile viewport with the larger text setting enabled and no horizontal overflow.
- Today shows only explicitly shared recent activity. The private weight history migration preserves measurement values, dates and identifiers at gram precision.
- Individual and bulk routine privacy controls were verified in the mobile browser. Automated checks confirm that private completion records and the partner's sharing choices are retained.
- Automated formatting, syntax and regression checks passed for these journeys.

## Production and iPhone preparation checks

- Production HTTP verification passes for the app shell, manifest, app icons, security headers, registration protection and authenticated dashboard restrictions. A development server fails the production verifier as expected. Tests cover trusted-proxy rate limiting and protect test-only routes from production access.
- The mobile sign-in screen exposes the iPhone installation instructions at a 320 CSS pixel viewport without horizontal overflow. Remembered sign-in restored the authenticated view after reload and in a new browser tab. Signing out cleared both views. After stopping the local QA server, the service worker still loaded the public sign-in shell.
- The installed app uses safe-area insets, standalone metadata and a device-local opt-in session binding. These browser tests use Chromium and disposable synthetic data. Physical iPhone Safari installation, a publicly trusted certificate on the actual host, and real SMTP delivery still require the two-phone acceptance test documented in Deployment.
- The production dependency audit reported zero known vulnerabilities at the time of this check.

## Acceptance test from the release archive

- Fresh extraction of a generated ZIP into a separate directory. CRC, SHA-256 manifest (all 39 files), and absence of database or secret content confirmed. `npm ci` installed one development dependency. `npm run check` confirmed formatting and syntax in 24 JavaScript files, with all 15 tests passing.
- Started the local test preview from the extracted release archive. Two new synthetic accounts, invitation, and pairing succeeded. Symbolic journey to reunion with a 100-minute goal: 32 explicitly shared minutes → 32/100 in both accounts. Cooking date created and both independent participation states confirmed. 320 px layout with a visible success message after scrolling far down the form. **PASS**.
- After this test, only documentation was added or clarified. Application code was unchanged.

## Connection recovery and daily use (27 December 2026)

54 automated tests passed. Additional checks ran in emulated mobile Chromium at 320 and 390 CSS pixels with two synthetic accounts: interrupted saves, a response lost after storage, offline and online transitions, an unavailable dashboard after a successful save, concurrent edits, rejected invitation codes and passwords, check-ins, answering a proposal from Today, and sharing of invitations, exports and calendar files with a stubbed share sheet. No page overflowed horizontally and all measured controls were at least 44 CSS pixels high. The real iOS share sheet and installed app still need the physical two-phone test described in [Deployment](DEPLOYMENT.md#two-phone-acceptance-test).
