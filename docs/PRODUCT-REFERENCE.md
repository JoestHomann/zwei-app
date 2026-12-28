# Product specification — ZWEI

## Product direction

For two adults in different cities: individual wellbeing goals, shared routines and positive accountability. Users sign in independently. Their shared view represents only the data both have chosen to contribute. No diet or weight prescriptions without being asked, comparison of kilograms lost, punishment for missed goals or assumed participation.

### Must-have journeys

| ID  | User story and done condition                                                                                                                                                         | Priority                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| P01 | I can create my own account, sign in/out, recover access and remain signed in securely on my own device.                                                                              | MVP slice 1              |
| P02 | I can connect with one person using a time-limited single-use code and see who I am connected to. Both may disconnect. A third account cannot join.                                   | MVP slice 1              |
| P03 | I can add/edit/delete a workout (type, duration, civil date); the dashboard recomputes my own current week and past data is retained.                                                 | MVP slice 1              |
| P04 | I can share a workout with my pair by affirmative choice and unshare it later; my partner sees shared totals and visible entries only.                                                | MVP slice 1              |
| P05 | I can set my own weekly active-minutes goal, choose whether to share a weekly goal, and see a team goal that is won when both of us reach our own goal.                               | MVP                      |
| P06 | I can record optional weight, view personal history, add/change a voluntary goal and delete an entry. Weight and goal stay entirely private by default and in v1 are never shareable. | MVP                      |
| P07 | I can tick and untick daily routines (movement, consciously planned meals, rest), independent of partner's routine. Optional sharing is per check-in, not forced.                     | MVP                      |
| P08 | We can schedule a sport date, suggest changes, accept or decline, and see local time. No external calendar or push in v1.                                                             | MVP                      |
| P09 | I can send a simple High Five to my partner in app. No spam, no hidden tracking.                                                                                                      | MVP                      |
| P10 | I can disconnect at any time, export my own personal data and request deletion of account and derived records. No shared access to historic data after unlink.                        | Before real-data release |
| P11 | I can use a readable mobile UI with large tap targets, accessible chart text alternatives, safe areas and useful empty/error states.                                                  | All slices               |

### Out of scope for the first release

Added since: activity recording with GPS, eaten meals with photo and nutritional values, and answers to posts, see [Architecture](ARCHITECTURE.md). Originally out of scope: persistent calorie/macro tracking, personalized dietary recommendations, coach-generated health recommendations, automatically formulated weight targets, GPS or location tracking, GPS routes, wearables/HealthKit/Health Connect, photo uploads, messaging/chats, social groups, rankings, push notification delivery, subscriptions, AI and fully offline synchronization. Add them separately with focused requirements and privacy review. Routines are manual and independent of precise calorie estimation.

### Screens and navigation

Five tabs. Use English throughout the application, source code, and documentation. Keep recurring user-facing text in a compact dictionary for consistent phrasing. Avoid premature multi-locale infrastructure. Nutrition contains the optional private ingredient calculator and retailer product comparison, using package labels and public food data.

1. **Today** — latest moment and mood of both partners, then a feed of the posts both partners shared since yesterday evening, with older posts behind a disclosure. Reactions with High Five and heart, replies, nudges, and one share button for photos, messages and moods. Unpaired state: own entries and a clear connect button. Never use fake active/online indicators.
2. **Activity** — record or add a workout; own week and private weight; totals. Failure must not drop draft. Partner's items are not shown.
3. **Plan** — reunion date, connected days and the team goal, which is won when both partners reach their own weekly goal. Workout dates: suggest once or weekly, accept, decline, cancel, edit own proposal, start or log. Display both local times when they differ. Cooking dates with an optional time. A private goal of the partner is shown as not shared.
4. **Profile** — collection of own activities with filter, photo and map, edit/delete/share own only; edit display name, private personal goal and weight history (optional private inputs); routine share preferences; connection management, export/delete controls, logout and accessibility settings. Independent account identities replace the demo's profile switcher.

### Interaction details

- Onboarding: credentials -> verified email (or configured auth provider) -> display name/timezone -> optional goals -> create pair / join / skip. No goal is mandatory and unpaired app remains functional. Invite code shown only to creator, manually shared by user; no automatic outbound email to partner. Account verification email is part of explicitly initiated sign-up.
- Training form: sensible unit label; allow today or past date; duration 1..600 integer minutes per entry (technical field limit, not a recommendation), closed enum of types. Choose whether to share for each entry, default private. Empty date/minute values produce field errors. No client-side user switching. Save state and update once server confirms.
- Weekly challenge: each partner runs towards an own goal, and the team wins when both reach it. No default comparative ranking. A partner only learns whether the goal was reached, and only if the owner shares that.
- Weight: unit kg on screen, canonical grams in DB. No weight target populated from memory or demo. The daily calorie limit is calculated only on request, see [Architecture](ARCHITECTURE.md); chart shows literal measurement dates, not extrapolated weights; empty state and deletion. Trend chart has accessible list; never include partner's values.
- Check-in: three low-pressure routine toggles, not a medical assessment. Undo always available; no streak punishment. Share only explicitly chosen status with current partner.
- Date: pair-local or own timezone choice clearly visible when entering an absolute instant. Proposed/accepted/declined/cancelled labels; no promise of calendar invitations, calls or push.
- High Five: button produces a single durable event with locally displayed feedback; rate-limit repeated signals and do not imply notification when none delivered.
- Disconnect: informative confirmation, then immediate server-side access revocation for both. Personal data retained by owner. No ability to delete partner's personal logs.

### Design system

The Athletic Orange design system replaces the original green and lime identity. Colour tokens, usage rules and themes are defined in [UI and UX guidelines](UI-UX.md#design-system-athletic-orange).

| Token                 | Value / use                                                                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| spacing               | 4 / 8 / 12 / 16 / 24 / 32 px-equivalent                                                                                                |
| radius                | 8 control, 12 card                                                                                                                     |
| typography            | Barlow Condensed 700 for headings and measurements, system sans-serif for everything else; body 16, labels 14+, title 40–52 responsive |
| touch / accessibility | aim 44x44 or larger, visible focus, screen-reader labels, no color-only meaning                                                        |

Layout starts at 320px width and adapts up, supports larger text and safe areas. On narrow screens the two cards can stack instead of truncating. No fixed pixel viewport assumptions. Make a few reusable Card/Button/Input/Progress components based on actual screen needs. Use system icon family consistently; do not mix emoji with icon labels unless intentional.
