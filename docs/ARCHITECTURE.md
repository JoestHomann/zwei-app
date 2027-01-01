# ZWEI — Architecture and evolution

## Principles

Two independent accounts with a voluntary pairing. Shared goals encourage activity and support. Private health data belongs exclusively to the person who records it. A new pair must never gain access to data from a previous pairing.

## Release architecture

This release is a responsive, installable **Progressive Web App (PWA)** that users can add to their iOS or Android home screens through the browser. The frontend and API use the same origin. Node.js 24 provides HTTP and SQLite, and Nodemailer provides configurable SMTP transport. The interface uses modular JavaScript, CSS, and HTML files, with separate API client, views, date/statistics logic, and calendar generation. The server separates validation, cryptographic primitives, accounts, initial migrations, routines, and the symbolic journey. The store coordinates transactions and shared dashboard projections. See `API.md`. Full shared offline synchronization and background push notifications are future extensions. Health data is not stored in browser storage, except for a running activity recording as described below. A native Expo app with server-backed SecureStore authentication remains a possible future iteration.

## Account access

Accounts are enabled for sign-in after the email link is confirmed with the existing password. Password recovery is available only for previously verified addresses. The account module generates purpose-bound single-use tokens and stores their hashes. The delivery function builds links using the configured origin. When a link is opened, the browser removes the fragment from the address bar and keeps the token in memory until confirmation. A successful password change atomically revokes all previous sessions and account links and requires a new sign-in. The local QA inbox contains synthetic messages in memory only. The design follows the [OWASP password recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) and [email verification guidance](https://cheatsheetseries.owasp.org/cheatsheets/Email_Validation_and_Verification_Cheat_Sheet.html). Transport options are documented by [Nodemailer SMTP](https://nodemailer.com/smtp).

The remembered sign-in option is on by default, because an iPhone ends a web app soon after it is left, and can be turned off on a shared device. It stores only the opaque expected account identifier on the device. It is not a credential and cannot authenticate a user. A fresh standalone PWA view must obtain a dashboard from the server with the still-valid HttpOnly session cookie and a matching actor. Locking or signing out clears the matching remembered binding, while a stale tab cannot clear a newer account's binding. Private data is never cached by the service worker.

## Signed-in devices

Profile lists every session of the own account, and a sign-in on a new device is reported by email (`server/sign-ins.mjs`). A browser is recognized by a random key in its own cookie, which lasts 400 days, gives no access and survives signing out. The database stores only its digest. The device name is built on the server from a fixed list of words. The IP address, the location and the full browser identification are neither stored nor shown.

- The first sign-in within an hour after confirming the email address is not reported. At most five new devices an hour are, so that somebody with the password cannot flood the inbox.
- Ending a session from the list, or setting a new password, also makes its device new again.
- Safari and the Home Screen app on an iPhone keep separate cookies and therefore count as two devices.
- The list has its own tables next to `sessions`, so an older release can be restored. Sessions of an older release are listed as unknown until their device opens ZWEI again.

## Meal photos

Photo estimates use the ChatGPT plan of the signed-in account ([setup](CHATGPT.md)). `scripts/chatgpt.mjs` signs in on a computer and hands the connection to the server. Tokens are kept in a private file next to the database rather than in it, so that backups and exports never contain them, and they are never sent to the browser. `server/chatgpt.mjs` refreshes them and calls OpenAI; `server/meal-photo.mjs` holds the question and checks the answer. The photo is reduced on the device and passed on once. Estimates are only added after review.

## Shared feed

The feed combines three kinds of explicitly shared entries: activities, eaten meals (`server/meal-posts.mjs`) and reached goals (`server/goals.mjs`). It is assembled on the device from the dashboard (`web/feed.mjs`). Every entry stores the pair it is shared with, so disconnecting hides it and a later pairing never sees it.

Photos are stored in the database (`server/photos.mjs`), so that one backup covers everything and deleting an account removes them. They are reduced to 1080 px on the device, which also drops location data. A photo has no sharing state of its own: it is readable for a partner only while an entry using it is shared. New kinds of entries with photos extend that one rule. A profile picture follows the pairing instead: the current partner can read it, like the name. It is cropped to 512 px on the device (`web/picture.mjs`). The app keeps loaded photos in memory only and discards them with the private view. At roughly 200 KB per photo, a few meals a day add a few hundred megabytes a year to the database and each backup.

Answers to posts (`server/reactions.mjs`) refer to a post by type and ID. Every write checks that the post is currently shared with the pair, and answers are deleted once it is not. The emoji of a reaction stands in its own column next to the earlier kind, so that an older release can be restored and shows it as a heart. A repeated workout date (`server/dates.mjs`) is stored as separate dates with a common series, so that one week can move or be cancelled without the others.

Releases before the team goal stored a joint minute goal, a symbolic journey and an exercise calorie goal. Their tables and columns remain in existing databases but are no longer read, so an older release can still be restored.

Weekly goals are evaluated on the server whenever an activity or goal changes. A reached goal is stored with its week, follows later corrections and is withdrawn if the activities no longer add up. Results older than the previous week are not announced.

Exercise calories are estimated as `(MET - 1) × weight × hours`, with MET values from the [2024 Adult Compendium of Physical Activities](https://pacompendium.com/), unless the person enters a value from their watch. Together with type and duration, such a value would reveal the weight. Calories are therefore never sent to the partner.

### Calorie limit

`web/calories.mjs` calculates the daily limit for the preview, and the server repeats the calculation before saving:

1. Resting needs follow [Mifflin-St Jeor](https://pubmed.ncbi.nlm.nih.gov/2305711/): `10 × kg + 6.25 × cm - 5 × age`, plus 5 for men or minus 161 for women. Without an answer the middle (minus 78) is used. The formula comes from adults aged 19 to 78, so younger people cannot use it.
2. They are multiplied by the activity of a usual day, 1.4 to 2.0, plus 0.3 for 30 to 60 minutes of exercise on four or more days ([Verbraucherzentrale](https://www.verbraucherzentrale.nrw/wissen/lebensmittel/gesund-ernaehren/ernaehrung-umsatz-kalorien-wie-viel-energie-benoetigt-der-koerper-102519)). The 0.15 for two to three days is half of that and our own assumption. Exercise is therefore included, and calories burned in activities are not added to the goal.
3. The chosen pace is subtracted with the rule of thumb of 7700 kcal per kilogram. 0.5 kg a week is about 550 kcal a day, in line with the [German obesity guideline](https://pmc.ncbi.nlm.nih.gov/articles/PMC4233761). 0.75 kg is the fastest choice.

Weight loss never lowers the limit below 1200 kcal for women and 1500 kcal for men or without an answer. These are common lower bounds and a product decision. The limit keeps the weight when the current or goal weight is below a BMI of 18.5, or when the goal weight is reached. The result is an estimate, not medical advice.

`web/week.mjs` compares the last complete days with the goal, on the device only. A day counts when it has entries, all of them have an energy value and they add up to at least half of the goal. Days before the current limit are left out. A slower pace is proposed when at least ten of the last 14 days count and more than half of those are over, and only while the calculated limit is still the goal.

### Weight check

`web/weight-check.mjs` compares the weight with the planned pace over three weeks, or four if the person chooses so because their cycle affects the weight. It runs on the device and only while the calculated limit is still the goal and weight loss is planned. It never changes anything by itself. The thresholds are product decisions, not medical limits:

- **Trend.** A straight line through all entries of the period, so no single entry decides. The smoothed line of the chart lags behind and would report a slower loss than there is. It needs at least five entries in three weeks (seven in four), with some in the first and last five days. Without an entry for more than four days, the diary asks for one.
- **Difference.** A gain of at least 0.5 kg, less than half of the planned loss, or a loss of more than one and a half times the plan and at least 0.25 kg a week above it. The first week of a new limit mostly loses water, so a fast loss counts one week later.
- **Diary first.** If less than two thirds of the days are fully logged, or the average including cheat days is more than 5 % over the goal, the limit is not the reason. ZWEI then offers two weeks of closer logging or a slower pace, never a lower limit.
- **Limit kept.** The needs were estimated too high. The person chooses between 100 to 200 kcal less a day, two to four extra sessions of 30 minutes a week, half of both, or no change. The sessions raise the existing weekly activity goal, starting from what the person does now. After a fast loss ZWEI offers 100 to 200 kcal more, or points out that the limit was not used up.

A lower limit is stored as a correction of the estimated needs (`calorie_checks`), so it survives a new weight or pace. Other answers about the body or the day start without it. The correction is at most 500 kcal, and the lowest limits above still apply. The server checks both again. Every answer starts a new comparison, except closer logging, which is looked at after two weeks. While this hint is visible, the slower pace after two weeks over the goal is not proposed as well.

## Own week in Activity

The own week in Activity (`web/active-week.mjs`) is calculated on the device from the own activities in the dashboard, which holds the latest 500. When that list is full, weeks start after its oldest one, because that week could be incomplete. A comparison of calories needs a value for every activity on both sides, otherwise it is left out.

## Activities done together

An activity both did is shown as one, but stored as one entry per person (`server/together.mjs`). A link joins them. Duration, distance, calories, route and photos stay with the person, so goals, totals, export and privacy work without exceptions. Type, date and note are written to both entries. A link with a single entry is an open question, so nobody gets an entry without confirming it. Deleting an entry, an account or the pairing ends the link in the database itself and leaves the other entry in place.

ZWEI suggests joining two entries of the same type whose times overlap, or on the same day if a time is unknown. The comparison runs on the server and only tells the owner of a private entry about it.

The first photo of an activity stays in `workout_photos`, which older releases read, and further ones are in `workout_more_photos`. Messages and meals work the same way with `message_more_photos` and `meal_more_photos`, so an older release shows their first photo. After restoring an older release on the same database, joined activities appear as two entries and only the first photo of each person is visible. Nothing is deleted, and both return with the next update.

## Connection loss and drafts

When the server cannot be reached, the client removes private data from the page and keeps unsaved form input and the ingredient calculator in memory. They are bound to the account and pair, never include passwords, are never written to browser storage, and are discarded when the view is locked, the account or pair changes, or the app is closed. The client repeats only the dashboard request while reconnecting. Changes are sent again only when the user submits them.

Each new entry carries a random submission identifier that becomes its row ID. After reconnecting, the client compares unsaved drafts with the dashboard to recognize entries that were stored before the response was lost, and the server rejects duplicates independently. This avoids a separate idempotency table and a schema migration. A conflict (409) reloads the latest state and keeps the user's input for review.

## Notifications

Notifications use the push services of the browsers directly (`server/push.mjs`, `web/push.mjs`), without another provider or package: [Web Push](https://www.rfc-editor.org/rfc/rfc8030), [encryption](https://www.rfc-editor.org/rfc/rfc8291) and [VAPID](https://www.rfc-editor.org/rfc/rfc8292). On an iPhone they need iOS 16.4 and the app on the Home Screen.

- One confirmed change causes at most one notification to the partner. It is sent after the response, so a slow push service never delays or fails the change.
- A notification can be read on a lock screen. It names what happened, never a message, a title or a health value.
- A device is registered for one session. Signing out, a new password and deleting the account remove it.
- The server only contacts the known push services, without following redirects.
- The key pair of the server is created on first start in `ZWEI_PUSH_FILE`, outside the database and its backups. If it is lost, devices register again when ZWEI is opened.
- The badge on the app icon counts proposals waiting for an answer while ZWEI is open and unread notifications while it is closed.

## Workout import

A shortcut on the phone sends workouts to one endpoint (`server/imports.mjs`). It is the only write without a session and an origin check, so its key is random with 256 bits, accepted in the `Authorization` header only, stored as a digest and valid for nothing else. An import is remembered by account and start time, which makes sending the same days again harmless.

## App updates

The server derives a version from the content of `web/` and writes it into the app shell and the service worker, so no version number is maintained by hand. `GET /api/health` reports the current version. An open app compares it with its own on launch, when it returns to the foreground, after reconnecting and every five minutes. A difference shows an update prompt, and Profile always shows the current state. The app never reloads by itself, because drafts exist in memory only. Updating asks before unsaved work is discarded and reloads only after the server has answered.

The service worker loads the app from the network first and uses its stored copy only without a connection. Each version has its own offline copy, which replaces the previous one as soon as it is complete.

## Activity recording

A recording runs in its own screen outside the regular views (`web/recorder.mjs`), so refreshes and connection loss do not interrupt it. `web/track.mjs` holds the logic without browser APIs: it filters imprecise and implausible positions, sums the distance and simplifies the route until it fits into one request.

iPhones can close a web app at any time, and losing an hour of exercise is worse than keeping it on the device. The current recording is therefore the one exception to keeping personal data out of browser storage. It is bound to the account, removed once it is saved or discarded, and removed when another account signs in or the user signs out.

Web apps receive no positions while the screen is locked. The app keeps the screen on where the browser supports it and says so. Recording in the background would require a native app.

A route can reveal where someone lives. It is stored separately from the workout, returned only to its owner and included in their export. Sharing an activity shares its type, time and distance. Map images are requested by the server, so OpenStreetMap sees the map section but not the person's IP address or account. The server follows the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/), which suits a private app with two users. A larger audience needs a commercial or self-hosted map service.

## Training plan

The training plan (`web/training.mjs`) consists of rules without browser APIs or an AI service. The next workout follows only from the settings and the saved workouts, so the same history always gives the same result and nothing planned has to be stored. `web/exercises.mjs` lists the exercises; an id must never change, because saved workouts refer to it.

- **Choice.** Two or three workouts a week alternate between two full-body days, four between upper body and legs. Each day is a list of movements, and each movement a ladder of versions from easy to hard. Exercises that need missing equipment, strain an area the person wants to spare or were excluded by them are left out, and another movement takes the place.
- **Progress.** An exercise grows from the lower to the upper end of its range. "Too easy" adds a step to every set, "Just right" to the weakest one, "Too hard" repeats. At the top the next version follows, or more weight. Two hard workouts below the goal lead one version back, and the harder one returns only after "Too easy". After more than 14 days the goal drops by about a fifth.
- **Gym.** The place is part of the settings and can change at any time; the history stays common. Each movement names several machines or free weights. The first one is planned, "Machine taken?" offers the next for today only. Experienced people get free weights first. Reps grow from 8 to 12, then the weight takes one step up and the reps start over. The first weight is a careful guess per level; "Too easy" and "Too hard" change it by about a tenth. On assisted machines more weight means more help, so the direction is reversed.
- **Feedback.** People never set reps. During an exercise "Too easy", "Too many reps" and "Too hard" change the sets that are left: the weight if there is one, otherwise the version or the reps. After the workout every exercise can be rated once more. Excluded exercises are sent with the finished workout, so this also works without a connection in the gym. The weight can be corrected, because machines differ.
- **Together.** A shared workout date for training starts the next workout of each person's own plan. Saving it completes the date like a recording does. Both only see that the other trained, never which exercises or weights.
- **Other sport.** A run or ride of at least 60 minutes or 10 km today or yesterday takes one set from the leg exercises.

The animations are drawn by ZWEI itself. `web/exercise-poses.mjs` names a few joints per pose, seen from the side, and `web/figure.mjs` calculates elbows and knees from fixed bone lengths and moves between the poses. No images, videos or outside sources are involved, so they work offline and may be published with the source.

The workout screen (`web/trainer.mjs`) works like the recording screen: it lies outside the regular views and keeps the workout on the device until it is saved or discarded. It is saved as an activity of the type Strength training through `POST /workouts`, so weekly goals, sharing and safe retries stay the same.

## Products and barcodes

Products come from Open Food Facts. Its older search on `world.openfoodfacts.org` answers anonymous requests with an error page when it is busy, which broke the first version of the finder. ZWEI therefore searches through `search.openfoodfacts.org` and uses the older service only to look up a single barcode, with the search as fallback. Results are limited to products sold in Germany. Store information is free text entered by the community, so a store filter asks for all common spellings and the store's own brands.

Barcodes are read on the device. Safari offers no barcode reader, so `web/vendor/barcode.mjs` contains the EAN part of `@zxing/library` (Apache-2.0). It is the only third-party code sent to browsers, is loaded when the scanner opens, and is rebuilt with `npm run vendor` from `scripts/vendor/barcode.mjs`. Camera pictures never leave the device. The same command builds `web/vendor/emojis.mjs`, the list of emojis with their English names and keywords from `emojibase-data` (MIT), which is loaded when all emojis are opened.

Saved products belong to one account and are not shared.

## Food diary

A day consists of breakfast, lunch, dinner and snacks. Every tap on a plus is saved at once, because iPhones may close a web app at any time. Foods of one part of the day form one row in `meal_posts` with the name of that part, so it can be shared as a single post. The server adds up its totals. Food added after sharing starts a new private row, so nothing reaches the partner without a decision. Meals with their own name, a photo or a total typed by hand stay separate.

`web/diary.mjs` contains the rules for a day and for the foods on offer, `web/diary-view.mjs` the pages. Usual foods are ranked on the device by how recently and how often they were eaten, four times as strongly at the same part of the day. What was added to the open meal does not count yet, so the list never moves under the finger. Meals saved before the diary existed have no part of the day and are shown by the time they were saved.

### Saved and planned meals

`saved_meals` and `planned_meals` are tables of their own (`server/meal-plans.mjs`). A plan is never a row in `meal_posts`, so the daily total, the weekly average, the weight check and the partner cannot count it by mistake, and an older release simply ignores it. Ticking off a plan adds it to the diary and deletes it in one transaction. Plans and saved meals are never sent to the partner.

`web/meal-planner.mjs` contains the rules. Recent meals are the different combinations of foods eaten at one part of the day; amounts do not make them different, and the newest amounts are offered. Snack ideas need a daily goal and a plan. They appear once breakfast, lunch and dinner are covered or at most 35 % of the goal is open, because more than that belongs to a missing meal, and disappear below 50 kcal. Candidates are own snacks with their last amount, meals saved as a snack, snack recipes that suit the person, and a piece of fruit. They are ranked by how much the person likes them, by the protein still missing and by how well they fill the gap. Nothing over the remaining calories, nothing disliked and nothing already on that day is offered.

## Recipe suggestions

ZWEI brings its own recipes (`web/recipes.mjs`), written for one person because partners usually cook apart. Their amounts refer to `web/ingredients.mjs`, so nutritional values are calculated and a cooked recipe can be saved as a meal. The values come from the USDA National Nutrient Database, Release 28. Tests hold every recipe to a range of calories and a least amount of protein, fiber, vegetables and fruit.

The collection is built in rather than fetched. It needs no account or key, works offline, sends nothing about a person to anyone, and every ingredient is known, so a dislike or diet can be guaranteed. Public recipe databases describe ingredients as free text, mostly without nutritional values, which allows neither.

Suggestions are chosen on the device (`web/suggestions.mjs`) from the ingredients a person has chosen, their own meals, saved products and ratings. A chosen ingredient counts most, in proportion to the rest of the dish, so one liked fruit does not carry a recipe of unfamiliar ingredients. A disliked ingredient always rules a recipe out. `madeOf` lists what contains another food, so disliking chickpeas also covers hummus. Oats and oat flour are separate on purpose. Foods are recognized by English and German names. Recent meals count more, each pick makes similar recipes less likely to follow, and a small daily variation keeps the list fresh. No service or model is involved, so nothing about eating habits leaves ZWEI and every suggestion can be explained.

The server stores only ratings, liked and disliked ingredients and the diet (`server/recipes.mjs`). They are private, part of the export and deleted with the account. Diets and exclusions follow from the ingredients. A test fails if an ingredient of a recipe is not recognized, because it could otherwise slip past an exclusion. To add a recipe, extend the list and add a photo; its `id` must never change, because ratings and photos refer to it.

Every recipe has a photo of a similar dish, taken from Flickr through the Open Images dataset. They are part of the app (`web/recipe-photos/`), so no other service learns what a person looks at. Each one exists as `<id>.webp` (800 x 600, for the opened recipe) and `<id>-small.webp` (160 x 160, for the list), and is only loaded when it comes into view. Browsers keep them for a week. `web/recipe-photos.mjs` names title, author and source, and the recipe shows them with the license, because CC BY 2.0 asks for it. Only use photos whose license allows changes and commercial use, that show no people, and that show no meat or fish in a recipe without it.

## Profile and planning preferences

Account setup is optional and its completion state is stored with the account. A planning time zone remains private until its owner explicitly shares it with their current pair. The sharing reference is cleared on disconnect and never carries over to another pair. Workout dates retain their canonical UTC instant, with device and shared partner time zones applied only for display. Display preferences store two non-sensitive readability flags locally on the device. Private weight records are stored in integer grams, with a transactional migration of the legacy kilogram column and an unchanged kilogram API.

## Extension guidelines

- Implement new domains such as routines, workout formats, reminders, and device integration as coherent vertical changes with backend validation, UI, tests, and documentation.
- Document API contracts explicitly. Add new fields with backward compatibility and make database changes through tested migrations and backups.
- Keep health data sharing voluntary and avoid competitive metrics. Render content as text.
- Authenticated writes require a verified session and validate the expected account and, where applicable, the current pair. Derive the authenticated identity exclusively from the session.
- For multi-device use, minimize conflicts, add appropriate version checks, and test concurrent writes. Repeated requests require explicit success handling.
- Deleted rows are overwritten in the database file (`secure_delete`), so deleted accounts and entries do not remain in it or in later backups. Older backups still contain them until they are deleted.
- SQLite is designed for small private deployments with one server process and a persistent local volume. Before scaling to multiple instances, migrate to PostgreSQL with transaction and migration tests. Use a local disk for SQLite.
- Before a larger rollout, complete an independent security review including account recovery, test actual email delivery, define privacy, deletion, and retention policies, test backups, perform physical iOS and Android acceptance testing, and add monitoring that excludes sensitive event data.

## Design reference and product research

`PRODUCT-REFERENCE.md` is the original product brief and describes the desired scope rather than a guarantee of implemented features. Inspiration comes from Paired (short daily conversations), Fitandem (different routines, one team), Finch (small encouraging gestures), and OneStreak (shared motivation). ZWEI combines these ideas with workout and cooking dates, independent participation, and private personal progress.

References:

- [Paired](https://www.paired.com/frequently-asked-questions)
- [Fitandem workout partners](https://fitandem.com/workout-partner-app/)
- [Fitandem shared fitness streaks](https://fitandem.com/shared-fitness-streaks/)
- [Finch good vibes](https://help.finchcare.com/hc/en-us/articles/37780369483533-Sending-Good-Vibes)
- [OneStreak](https://www.onestreak.fit/)

ZWEI uses its own code and design.
