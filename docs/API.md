# API contract (v0.1.0)

All endpoints are same-origin under `/api`. POST requests use JSON (`Content-Type: application/json` and an allowed `Origin`), and responses are JSON. Errors have the form `{error: "..."}` with an HTTP status. An unexpected error (500) names a reference that also appears in the server log, see [Deployment](DEPLOYMENT.md#finding-the-cause-of-an-error). Private responses use `Cache-Control: no-store`. Opaque sessions use HttpOnly cookies and additionally Secure cookies in production. They end after 30 days without use: `GET /dashboard` extends the session and its cookie at most once a day. The backend derives the account identity from the session.

## Public endpoints

- `GET /health`: operational and registration status without account data, including `emailVerificationRequired=true`. `version` identifies the served app; open apps compare it with their own to detect an update.
- `POST /register`: `{name,email,password,code?}`. Passwords have 12–128 characters. The private registration access code is separate from the partner invitation code. Returns `{ok:true,verificationRequired:true}` without a valid session cookie. A verification email is initiated for a new address. Previously registered addresses receive the same response.
- `POST /login`: `{email,password}`. A correct password and verified email create a new session and revoke the previous cookie. A correct password for an unverified account returns `{ok:true,verificationRequired:true}` without a valid session cookie and initiates another verification email within the sending limits.
- `POST /verify-email`: `{token,password}`. The single-use verification link (24 hours) and existing account password confirm the address together. Success returns `{ok:true}` and revokes existing sessions and account links. Sign in normally afterwards.
- `POST /recover`: `{email}` → `{ok:true}` for known and unknown valid addresses. Only verified accounts receive a recovery link. The session and account stay unchanged.
- `POST /reset-password`: `{token,password,passwordConfirmation}`. Single-use recovery link (30 minutes), new password of 12–128 characters, and matching confirmation. Success returns `{ok:true}` and atomically revokes all old sessions and account links. A separate email announces the change. Sign in normally afterwards.

Verification and recovery tokens use 256 bits of randomness and SQLite stores only their SHA-256 digests. Links use the configured origin and a URL fragment. Submit the token in the appropriate JSON POST body. New links are limited to one per minute and three per hour for each account and purpose. Public authentication endpoints are also rate-limited per IPv4 address or IPv6 /64 network. Accepted registration and recovery requests use the same minimum response time. Email delivery runs independently of the HTTP response, and delivery errors reveal no account existence information.

## Sessions and context

- `GET /dashboard`: optional `X-Zwei-Actor` header prevents account switching in a stale view. Contains `me` including `emailVerifiedAt`, `pair` (or `null`), `workouts`, `mealPosts`, `goalResults`, `activityTotals`, `weights`, `routines`, `dates`, `meals`, `checkins`, and `encouragements`.
- Every authenticated write, **including logout**, and `GET /export` binds the account via `X-Zwei-Actor: <me.id>` and the pair via `X-Zwei-Pair: <pair.id>` or `none`. A mismatch returns 409 without a mutation.
- `POST /logout`: `{}`; revokes the session.
- `POST /account/delete`: `{password}`; confirmed deletion of the current account, with up to 20 attempts per minute. Disconnects the pair. The partner retains their own data.
- `GET /export`: own personal data as JSON. Meals contain a `photoId` instead of the image. Partner weight and partner content are excluded. The export is never forwarded automatically.

## Pairing

- `POST /pair/invite`: `{}` → `{code,expiresAt,invite}`. The code is random, valid for 24 hours, and single-use. Plaintext is returned at creation only. The database stores its digest.
- `POST /pair/join`: `{code}`. A pair has at most two accounts, enforced transactionally.
- `POST /pair/disconnect`: `{}`. Removes shared pair-specific data. Personal workouts and routines become private and require explicit sharing in a future pairing.
- `POST /pair/goal`: `{reunionDate,goalDays?}`. Optional reunion date `YYYY-MM-DD` or `null`, connected days per week `1..7` or `null`. Both members can change shared settings, with the last confirmed save taking effect. `pair.goalUpdatedAt` contains the last save time (UTC ISO string or `null` for older data).

## Personal content

- `GET /nutrition/products?q=skyr&store=lidl`: authenticated search for products sold in Germany through Open Food Facts. `q` needs at least two letters; `store` is optional (`aldi`, `lidl`, `rewe`, `edeka`, `kaufland`, `penny`, `netto`, `dm`, `rossmann`). Returns up to 20 products with name, brand, Nutri-Score and values per 100 g; unknown values are `null`.
- `GET /nutrition/products/:barcode`: `{product}` for 8 to 14 digits, or `{product:null}` when unknown. Only the search text, store or barcode leaves the server, never the account. Answers are cached for a day and reused during an outage.
- `POST /foods`: saves a product for the signed-in account: `{name,energy,code?,brand?,protein?,carbs?,sugar?,fat?,saturated?,salt?,grade?}` per 100 g. A known barcode updates the saved product. Up to 1000 products, listed as `foods` in the dashboard and export, never shared.
- `DELETE /foods/:id`: removes an own saved product.
- `POST /nutrition/photo`: `{image}` with a JPEG data URL of up to 1.5 MB. Returns `{items:[{name,grams,per100,protein,carbs,fat}]}` (per 100 g, nutrients can be `null`) estimated with the ChatGPT plan of the signed-in account. `409` without a connection, `429` at the plan's limit or after 20 photos per hour. Available when `ZWEI_CHATGPT_FILE` is set; the dashboard then contains `chatgpt:{connected,email}`.
- `POST /meal-posts`: `{id?,title,date,shared,valuesShared?,photo?,energy?,protein?,carbs?,fat?,items?}` saves an eaten meal with its totals in kcal and grams, for today or an earlier date. `photo` is a JPEG data URL of up to 1.5 MB, `items` up to 100 `{name,grams,per100?,protein?,carbs?,fat?}` with optional values per 100 g, which only the owner receives. `shared=true` needs a current pair. With `valuesShared=false` the partner receives neither calories, nutrients nor amounts. The dashboard lists up to 100 own and 100 shared entries as `mealPosts` with `photoId`.
- `POST /meal-posts/:id`: `{shared}` shares an own meal or makes it private. `{title,date,energy,…}` with the fields of a new meal corrects it; its photo stays unless `photo` is sent, and `null` removes it. `DELETE /meal-posts/:id` removes an own meal together with its photo.
- `POST /nutrition-goal`: `{energy,protein}` sets an optional daily goal in kcal (1–20000) and grams (1–1000), or clears a value with `null`. It appears only in the owner's `nutritionGoal` and export.
- `POST /recipe-tastes`: `{id,liked}` remembers whether the person likes a recipe of ZWEI (`true`) or does not want to see it again (`false`); `null` forgets it. Listed as `recipeTastes` in the owner's dashboard and export.
- `POST /food-preferences`: `{diet,avoid,likes}` replaces all three, with `diet=all|pescatarian|vegetarian|vegan` and `avoid` as a list of `pork`, `beef`, `fish`, `eggs`, `dairy`, `gluten`, `nuts` and `soy`, and `likes` as names of ingredients offered on the Recipes page. Returned as `foodPreferences` to the owner only.
- `GET /photos/:id`: JPEG image, `no-store`. Readable by its owner, and by the partner only while an entry using it is shared with the current pair. Otherwise 404. Each account can store up to 1 GB of photos; further uploads return 409.
- `POST /chatgpt/disconnect`: revokes and removes the own connection. `{confirmed}` tells whether OpenAI confirmed it.

- `POST /profile`: `{name}` updates the current account's display name (1–80 characters after trimming). A connected partner sees the name on the dashboard.
- `POST /profile/setup`: `{completed: boolean}` finishes or reopens the optional first-run setup. New accounts start with `me.setupComplete: false`; pre-existing accounts default to complete.
- `POST /profile/time-zone`: `{timeZone,shared}` sets a valid IANA time zone (or `null` to remove it) and an explicit boolean sharing choice. `me.timeZone` and `me.timeZoneShared` are included in the owner's dashboard and export. Only the current pair can see the shared value in `pair.partner.timeZone`; disconnecting revokes sharing and a new pair must receive a new affirmative choice. Sharing requires a non-null time zone and a current pairing.
- `POST /personal-goal`: `{minutes,shared?,resultShared?,date?,expected?}`. `minutes=1..10080` or `null`. `shared=true` shares the goal value with the current pair. The goal is private by default. Optional `expected:{minutes,shared}` prevents overwriting an intervening change (409). Removing the goal or disconnecting revokes sharing. `me.personalGoalMinutes` and `me.personalGoalShared` are own settings. `pair.partner.sharedGoalMinutes` is the goal value explicitly shared with this pair or `null`. The partner's private activity minutes remain hidden. `resultShared` separately controls whether the partner learns that the goal was reached; without it, the current choice stays. `date` is the civil date of the person and selects the week to evaluate.
- `goalResults` in the dashboard: `{ownerId,kind,week,date,reachedAt,shared}` with `kind=activity` and the Monday of the week. `pair.partner.reportsGoal` is `true` when the partner reports whether the goal was reached. Neither contains a goal value or minutes.
- `POST /weight-goal`: `{kg}` sets a self-chosen private goal (20–500 kg, rounded to grams) or clears it with `kg=null`. The value appears only in `me.weightGoalKg` and the owner's export. There is no default or sharing option.
- `POST /setup/weight`: `{kg,goalKg,date}` saves the weight step of the first-run setup in one transaction. `kg=null` records no weight; otherwise the value becomes the entry for that civil date, replacing an existing one, so a repeated or corrected step never adds a duplicate. `goalKg` sets the private weight goal or clears it with `null`. Same ranges and privacy as `/weights` and `/weight-goal`.
- `POST /workouts`: `{kind,minutes,date,shared,kcal?,track?,meters?,note?,dateId?,startedAt?}`. `startedAt` is the start of an activity from a file, in ISO 8601 with time and offset. If an imported activity with nearly the same start is in the log, the answer is 409. `note` has up to 280 characters and is visible to the partner while the activity is shared. `meters` is the distance of an entry without a recording. `dateId` also completes that workout date for this person, if it is confirmed and has started. `kcal` are active calories (1–20000). Own entries are returned with `kcal` and `kcalEstimated`; without an entered value it is estimated or `null`. A partner never receives calories. An optional `track:{seconds,meters,route}` belongs to a recorded activity: 1–86400 seconds, 0–1000000 metres and up to 12000 characters of encoded polylines, one per uninterrupted segment. Workout title, 1–1440 minutes, civil date, explicit Boolean. Share or revoke sharing of an existing own entry through `POST /workouts/:id` with `{shared}`. `DELETE /workouts/:id` is restricted to the owner.
- `POST /workouts/:id/photo`: `{photo}` with a JPEG data URL of up to 1.5 MB adds or replaces the photo of an own activity, `null` removes it. Activities contain its `photoId`. Deleting an activity deletes its photo.
- `POST /workouts/:id`: `{kind,minutes,date,kcal?,note?,meters?,expected:{kind,minutes,date,shared,kcal?}}` edits an own activity with the same validation rules as creation. `expected` contains the originally loaded fields including sharing status. An intervening change returns 409. Sharing status and ID are preserved. Personal and shared totals immediately reflect the edited values.
- `GET /workouts/:id/route`: `{route}` of an own recorded activity. A partner sees `seconds` and `meters` of a shared activity in the dashboard but never its route. `hasRoute` marks own entries with a route.
- `GET /map/:z/:x/:y`: authenticated map image from OpenStreetMap, zoom 0–18, cached by the server for at least seven days.
- `POST /weights`: `{kg,date}`, private, with 20–500 kg rounded to integer grams in storage and returned in kilograms. `DELETE /weights/:id` is restricted to the owner. There are no automatic weight targets.
- `POST /routines`: `{kind,date,checked,shared}` with `kind=movement|food|rest`. Sharing requires `checked=true` and a current pair. Unchecking or revoking sharing removes shared visibility.
- `POST /routines/revoke`: `{id}` makes an owned routine private by ID. Passing `id: null` revokes all routine sharing with the current pair, including entries outside the bounded dashboard history. The operation retains check-in status and does not change the partner's entries. Repeated revocations are harmless.
- `POST /checkins`: `{mood,date}`; consciously shared voluntary signal.
- `POST /encouragements`: `{text, photo}`; durable message visible to the current pair and shown in Today. `photo` is an optional JPEG data URL, and with a photo the text may be empty. The nudge uses `Thinking of you 👋`. The same text can be sent once per 30 seconds, and each sender can send ten messages in 24 hours. Further requests return 429 without creating an entry. The dashboard returns the photo as `photoId`.
- `POST /encouragements/:id`: `{text}` corrects an own message. A changed text sets `editedAt`, which both partners see. Nobody is notified.
- `DELETE /checkins/:id`: removes an own mood with its answers.
- `DELETE /encouragements/:id`: removes an own message for both partners, with its photo and answers. Disconnecting also removes the photos of all messages.
- `POST /reactions`: `{postType,postId,kind,on}` with `postType=workout|meal|goal|checkin|message` and `kind=highfive|heart` turns a reaction to a post of the partner on or off. `{postType,postId,kind:"reply",text}` adds a reply of up to 280 characters, also to an own post, up to 200 per day. The ID of a goal post is `ownerId:kind:week`. A post that is not shared with the current pair returns 404. Making a post private or deleting it removes its answers. The dashboard lists the latest 1000 as `reactions`.
- `DELETE /reactions/:id`: removes an own reply.
- `push` in the dashboard: `{publicKey,posts,messages,plans}` with the public key for subscriptions and the kinds of notifications the person wants. Absent when notifications are not configured.
- `POST /push/subscribe`: `{endpoint,keys:{p256dh,auth}}` registers this device for the current session. Only the push services of Apple, Google, Mozilla and Microsoft are accepted, with up to five devices per account. The registration ends with the session.
- `POST /push/unsubscribe`: `{endpoint}` removes an own device.
- `POST /push/preferences`: `{posts,messages,plans}` as booleans, for all devices of the account.
- `POST /import-token`: returns `{token}` once and replaces an earlier one. `DELETE /import-token` revokes it. `workoutImport` in the dashboard is `{createdAt,usedAt}` or `null`.
- `POST /import/workouts`: `{type,start,duration,calories?,distance?}` adds one private workout and returns `{added,kind,minutes,date}`. It needs `Authorization: Bearer <token>` and no session, origin or pair header. `start` is ISO 8601 with time and offset. `duration` is a number of seconds, a clock time or a text with units. `distance` needs a unit (`km`, `m` or `mi`) and is ignored without one. Up to 20 requests per minute. See [Workouts from Apple Health](APPLE-HEALTH.md).

### Safe retries

`POST /workouts`, `/weights`, `/dates`, `/meals`, `/meal-posts`, `/encouragements` and replies through `/reactions` accept an optional `id` of 32 lowercase hexadecimal characters, generated by the client for one submission. Repeating an identical submission with the same `id` returns success without creating another entry, including inside the encouragement interval. The same `id` with different details, or one that belongs to another account, returns 409. Without an `id`, the server generates one and every request creates an entry.

## Workout dates

- `POST /dates`: `{title,date,minutes,repeats?}`, with a canonical UTC ISO timestamp (`YYYY-MM-DDTHH:mm:ss.sssZ`). 1–240 minutes. `repeats` adds up to 11 later timestamps in order; all dates then share a `seriesId`. New status is `proposed`.
- `POST /dates/:id`: `{action,expectedDate,expectedRevision,series?}`. Actions `accept|decline|cancel|complete`. Only the recipient can accept or decline, and a proposal can be accepted only until its scheduled end. With `series=true`, `accept`, `decline` and `cancel` also apply to the later open dates of the series. Cancellation or rescheduling is prohibited after either person has completed the date. A date can be completed from 15 minutes before it starts. Completion is per account; the date is completed after both finish.
- `reschedule` uses the same route with additional `{date,minutes}`: increments the schedule revision, makes the editing member the proposer and requires renewed consent. Stale date actions are rejected.
- Calendar export is generated locally in the browser after the date is confirmed. ICS files contain no participants or invitations.

## Cooking dates

- `POST /meals`: `{title,date,notes,startsAt?}`; date from today to approximately one year in the future, optional notes of up to 1000 characters and an optional time as a UTC timestamp. The creator starts as `planned`, and the other person as `undecided`.
- `POST /meals/:id`: `{state,expectedRevision}`. States `planned|cooked|skipped|undecided`, with individual revisions. Stale actions are rejected.
- `DELETE /meals/:id`: restricted to the creator. Deletes the shared plan after UI confirmation.

## Data scope and calendar

Own and shared workout histories contain up to 500 most recent rows each. Charts and minute goals aggregate all relevant weeks regardless of the list limit. Weight history contains up to 500 entries, and shared domains have limited recent histories. The full own data export has no list limit. Weeks use Monday–Sunday and local civil dates. Workout dates use UTC and are displayed in the device time zone. If a partner explicitly shares a planning time zone, the client displays their corresponding local date and time when it differs. The input preview includes UTC offsets; nonexistent spring-forward times are rejected and edits preserve an existing instant during a repeated fall-back hour.
