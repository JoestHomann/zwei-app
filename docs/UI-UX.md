# UI and UX guidelines

ZWEI uses a mobile-first interface with an adaptive layout for larger screens. The design prioritizes the daily actions, private information and shared activities that users need.

## Research and application

| Principle                     | Implementation in ZWEI                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Visibility of system status   | Text feedback for saves, authentication and product searches. Progress indicators identify the goal and its current value.            |
| Match the user's mental model | Five stable, labeled destinations, each answering one question. See [Tabs](#tabs).                                                    |
| Control and freedom           | Confirm destructive actions, offer edit and remove controls and keep recovery options accessible.                                     |
| Consistency                   | Common typography, spacing, surface styles, navigation icons, form controls and primary action colors.                                |
| Error prevention and recovery | Native input constraints, clear fields, meaningful error messages and explicit confirmation for clearing the calculator.              |
| Recognition over recall       | Visible tab labels, and rows that show their current value before they are opened.                                                    |
| Efficiency                    | Quick access to logs, shopping, plans and account settings.                                                                           |
| Minimalism and hierarchy      | A single page heading, clear primary buttons, prominent measurements and grouped related information.                                 |
| Help                          | Contextual field hints, empty states and data source links.                                                                           |
| Accessibility                 | Keyboard focus indicators, a working skip link, labeled controls, comfortable touch targets and layouts that adapt to narrow screens. |

The accessibility baseline is WCAG 2.2 Level AA, including contrast, keyboard operability, reflow, visible focus and minimum target size. Interactive controls aim for a 48 CSS pixel height where practical. The baseline requires ongoing verification across browsers, devices and assistive technologies.

Errors keep the current screen and the entered values whenever the server has answered. Only a failed connection hides private data, with a clear explanation, automatic reconnection and the unsaved entry restored afterwards. On touch devices, invitations, data exports and calendar files open the system share sheet, with a download as the fallback. Confirmations disappear after a few seconds, while errors stay visible. Existing plans appear before the form for a new one, and a partner's open proposal can be answered from Plan. The Plan tab shows how many proposals are waiting.

Profile starts with the person, their last four weeks, personal bests and their three latest activities. Settings follow as grouped rows that show their current value and open one at a time. A tap on the own picture or initial chooses a profile picture. The circle in the sheet shows exactly what will be saved, and it stays open until the picture is stored.

The collection behind See all holds every own activity, grouped by month, with a small photo or a symbol for its type. One line of choices, the most used type first, narrows it to a type, or to shared or private ones; only choices that change the list are offered. An activity opens as a page of its own, because large photos and maps would tear the list apart: photo, figures, note, map, and in plain words who can see it. Its actions wait behind the same three dots as in Today. Going back returns to the same place in the list. Activities of the partner are never part of it, they stay in Today.

Recording comes first in Activity: choose a type, then Start. Manual entry is the fallback behind a row. While an activity runs, only its time, distance, map and controls are visible, with large targets for use on the move.

The training plan lives in Plan, because it answers what comes next. Activity only offers to start that workout, below the orange Start for recordings. The plan shows a single next workout with its exercises and gives a reason for each goal. The number of workouts a week counts, not fixed days, and a missed one is never pointed out. Home and gym are two tabs of the same plan. During a workout one step is visible at a time: exercise, rest, or the summary. ZWEI decides about sets, reps and weights; the person only answers with "Too easy", "Too many reps", "Too hard" or "Never plan this exercise", and every answer shows at once what changes.

Exercises are shown by a figure of thin lines with an open head and visible joints, seen from the side. Orange marks only what works, and the far arm and leg are grey. Every animation has a pause button. People who prefer reduced motion see the start and the end position side by side instead.

Your week in Activity puts one day in the centre. Seven bars from Monday to Sunday show calories, minutes or distance, and a tap opens a day: its burned calories, active time, distance and every activity with its own share. The week follows with its total, the average per active day and the way to the weekly goal. The running week is compared with the last one up to the same weekday, so a Tuesday never looks bad only because it is Tuesday. Less than last week has no warning colour. Estimated calories always say "about" (a "~" above the bars), and a missing value is named instead of shown as zero. Older weeks say only whether the goal was reached, because the goal may have been a different one.

Today opens with both people side by side, the partner first. Each tile shows the latest shared photo, activity, meal or goal, and the mood below it. A short message fills the tile only when there is nothing else. An empty tile offers a nudge to the partner, or sharing for oneself. A tap on a tile leads to its post.

One floating button opens the share sheet for a photo, a message or a mood. A mood is sent with one tap. What was typed or chosen stays when the sheet is closed or the connection drops, and problems are shown inside the sheet because it covers the page.

Shared entries appear below as posts: activities, meals with photo and nutritional values, reached goals, moods and messages. A single upright photo uses a 4:5 frame, others a square one. Several photos form one picture: the first is large, and up to three small ones share the height beside it. More would be too small to recognize, so the last one shows the number of the others. A tap opens every photo in full, to swipe through; on posts of the partner it waits a moment, because a second tap means a heart. Moods and messages without a photo take one slim row, so meals and activities stand out. Every own post has a menu behind three dots with the actions that fit it: edit, add or remove photos, done together, make private, delete. Activities and messages are edited in place, a meal opens in Nutrition. A corrected message is marked as edited, because the partner may have answered the first version. Posts of the partner and reached goals have no menu, because it would be empty. Partners answer a post where it appears, with an emoji or a short reply. Tapping a post twice sends a heart, and tapping twice again takes it back. Touching and holding it opens a row of six emojis, and the plus behind them opens all emojis with a search. The same row opens from the small face below the post, because gestures are invisible and cannot be used with VoiceOver or a keyboard. Each person has one reaction per post, shown there instead of the face. Today also covers yesterday evening from 17:00, so the morning does not start empty. On Sunday and Monday it opens with the week together. Without a partner, Today is a private diary of the own entries. A post from a partner in another time zone counts as today when the partner logged it on their own current day. Older posts stay behind Earlier posts. A meal is saved with one of two equal choices, sharing it or keeping it private, so nothing is shared by a default. Calories and nutrients can be left out of a shared meal. The daily goal is optional, private and never suggested. A goal that is not reached yet is described as on the way.

The diary in Nutrition opens with what is left of the daily goal, or with what was eaten when there is no goal. Seven small bars compare the last days and open them. Breakfast, lunch, dinner and snacks each have one plus. Behind it, the usual foods for that time of day come first with their last amount: the plus adds that amount at once, a tap on the name changes it first. Household portions such as one egg or one slice save weighing. The page stays open to add several foods until Done. Going over the goal is stated without a warning colour, and burned calories are shown but never added to the goal. Who can see a meal is always written below it.

Behind every plus, whole meals come before single foods: the meals the person saved by name, then the last different meals at that part of the day. The plus takes the whole meal, a tap on its name shows the foods. Every meal in the diary can be saved under a name.

Coming days open with the arrow or the date. Food added there is planned, and today offers the choice between Eaten and Planned, with Eaten as the default. A plan is lighter than what was eaten and has an empty circle; it counts only after a tap on that circle, which appears on the day itself. Below the calories left, one line says what remains after the plan. If that is enough for a snack, three ideas follow, each planned with one tap. A full plan gets no ideas, and a plan over the goal is stated without a warning colour.

One day a week can be a cheat day. It is taken for today only, has no goal, and can be undone until the day ends. Afterwards the diary says when it was used and when the next one opens, and adding a snack repeats that once in plain words. It never blocks an entry, never blames, and stays private.

Below the goal of today, the diary looks at the last seven days, so that one day over the goal never looks like a failed plan. It shows the daily average, the days within the goal and the weight trend. It never counts a streak, never lowers the next goal and uses no warning colour. After a day over the goal it says that the usual goal applies again and offers one filling recipe. "On track" appears only when the average supports it. Days that are not fully logged are named as such and count as neither, and a cheat day is not a missed day. After two weeks that were mostly over the goal, it proposes a slower pace once and puts the blame on the goal.

When the weight has not followed the plan for three weeks, a card above it says so in plain words, names the likely reason and lists the choices with their exact result. "Change nothing" is always one of them, and none is preselected. It uses no warning colour and only appears in the diary of the person, never in a notification.

Recipes in Nutrition are suggestions, not advice. Each one says why it is shown, and only when that is true. Rating a recipe never moves the others while the list is being read. A disliked ingredient, a diet or an exclusion always applies, even against what the person usually eats or likes. Recipes are balanced, but read like food to look forward to, not like a diet: name what makes the dish good, never what it leaves out. The recipes page never refers to weight or a goal. A photo shows what the finished dish looks like, small in the list and large in the opened recipe. It is labelled as a similar dish, because it was not cooked from this recipe.

A new account starts with a full-screen setup, one question per screen: weekly active minutes, current and goal weight, daily calorie limit, time zone and partner. Each step saves when it is confirmed and can be passed with Not now, and Skip setup leaves the flow at any point. If the app is closed midway, setup continues at the first step without a value. The same settings stay editable in Profile, which can also reopen setup, and the calorie limit in Nutrition. Users can increase text size and contrast from Profile. Date planning clearly identifies the device time zone and displays the partner's corresponding time only when they have chosen to share it. The private weight chart places recorded measurements at their actual dates, adds a smoothed trend line with a seven-day half-life, and includes a textual history.

An activity both did is one post with both names, one album and one column of figures per person. Whoever saves it chooses We did this together, and the partner confirms with one tap at the top of Today. Two entries that look alike lead to the same question. The full view names who added a photo. Each person can remove only their own photos and their own part of the activity.

## Tabs

| Tab       | Question                | Contains                                                                                                                  | Leaves out                                 |
| --------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Today     | What is new between us? | Latest moment and mood of both, share button, posts since yesterday evening, reactions, replies, countdown to the reunion | Recording, goal settings, dates            |
| Activity  | What am I doing?        | Recording, starting the planned workout, adding a past activity, weight, week by day                                      | Anything from the partner, past activities |
| Nutrition | What am I eating?       | Diary of the day in four parts, recipes for me, saved products, product search                                            |                                            |
| Plan      | What do we have ahead?  | Training plan, workout and cooking dates, connected days, team goal, reunion                                              | Posts, recording                           |
| Profile   | Who am I here?          | Four-week summary, bests, own activities, settings                                                                        |                                            |

Links to the former Together tab open Plan.

## Page structure

- Content sits directly on the page. Sections are separated by space and one rule, not by a box around each of them.
- A page opens with its main measurement or action at the largest size.
- Bordered groups are reserved for rows that open in place, as in Profile. They hold forms that are not needed every day.
- Entries of one kind form a list with one line of facts each. Details and actions open below the line. Entries that need an answer show their buttons without being opened.
- Sending something from Today starts at one floating button and happens in a sheet, so the feed stays the main content.
- Posts in Today run edge to edge on a phone, because they mix photos, activities and goals.
- ZWEI asks for notifications only after a tap on Turn on. The hint on Today can be dismissed for good; the setting stays in Profile.

These rules follow Apple's guidance on [layout](https://developer.apple.com/design/human-interface-guidelines/layout) (group with negative space or separators, disclose progressively) and Nielsen Norman Group's finding that [cards](https://www.nngroup.com/articles/cards-component/) suit mixed content but are harder to scan than lists for similar items.

## Design system: Athletic Orange

Bold athletic type, large measurements and neutral surfaces, with orange used only where it carries meaning. All colours are tokens at the top of `web/style.css`. Components never contain raw colour values. `tests/design-system.test.mjs` enforces this and checks the contrast of the token pairings in every theme.

### Colour tokens

| Token                                | Light                     | Dark                      | Use                                                   |
| ------------------------------------ | ------------------------- | ------------------------- | ----------------------------------------------------- |
| `--accent`                           | #FC4C02                   | #FC4C02                   | Data highlights, progress, active tab indicator, logo |
| `--accent-strong`                    | #D63D00                   | #D63D00                   | Primary button fill, with white text (4.6:1)          |
| `--accent-text`                      | #B83400                   | #FF8050                   | Orange text, icons and focus outlines on any surface  |
| `--accent-surface`                   | #FFF0E8                   | #2E1C14                   | Selected states                                       |
| `--bg` / `--surface`                 | #F7F7F5 / #FFFFFF         | #111111 / #1C1C1B         | Page and cards                                        |
| `--text` / `--muted`                 | #181818 / #686868         | #F5F5F3 / #A8A8A4         | Primary and secondary text                            |
| `--border`                           | #E5E5E5                   | #333331                   | Decorative dividers                                   |
| `--control-border`                   | #8A8A86                   | #7E7E7A                   | Input and button outlines, at least 3:1               |
| `--data`                             | #B9B9B4                   | #62625E                   | Past or comparison values in charts                   |
| `--success`, `--warning`, `--danger` | #1B6E3C, #7D5000, #B3172B | #6FCF92, #F0BD55, #FF8F98 | Real status only, each with a matching `-surface`     |

#FC4C02 reaches only 3.4:1 against white, so it is never used for text or behind white labels. The theme follows the device setting. The Higher contrast preference has its own light and dark values.

### Rules

- Each screen has one orange action type, its main task. Other forms commit with the solid neutral button, and remaining actions are outlined.
- Selected choices use the accent surface together with a check mark, `aria-pressed` or `aria-current`.
- In charts, orange marks the person's own or current value. The partner lane uses the neutral text colour, and past weeks are grey.
- Status colours always appear with a text label. Never use them for decoration.
- Avoid gradients, glows, shadows and saturated backgrounds.

### Type and data

Headings and measurements use Barlow Condensed 700, self-hosted under the SIL Open Font License (`web/fonts/OFL.txt`) and cached for offline use. Body text and controls use the system font. Units are smaller and muted, so the number leads.

The two lanes in the team goal are the recurring ZWEI motif: one lane per partner. Each lane runs towards that person's own weekly goal, so partners with different fitness levels contribute equally. The logo expresses the same idea.

### Logo

The mark is a Z made of two identical halves, one rotated by 180 degrees. Neither half is a Z on its own, and the gap between them stands for the distance between the partners. Orange is always the upper half.

- App icon (`web/icon.svg`): the mark in #FC4C02 and white on #181818. The mark stays inside the maskable safe zone. After changing the SVG, export `icon-192.png` and `icon-512.png` from it.
- Header wordmark (`web/index.html`): the mark is the first letter of ZWEI, so no separate symbol stands beside it. The other letters are custom outlines with the same 12 degree slant and use the text colour in light and dark mode.
- Do not add gradients, outlines or shadows, and do not recolour the halves.

### Design references

Each reference informs one discipline. None of their interfaces is reproduced.

| Reference      | Principle applied                                                                   |
| -------------- | ----------------------------------------------------------------------------------- |
| Strava         | Orange as a purposeful accent within an athletic identity                           |
| WHOOP          | Measurement first, then context, then detail                                        |
| MacroFactor    | Smoothed weight trend over individual entries, and one-tap amounts for faster entry |
| YAZIO          | Diary in four parts of the day, and frequent foods offered with their last amount   |
| Nike Run Club  | Bold condensed type and oversized numbers                                           |
| Gentler Streak | Supportive wording that never treats a quiet week or a weight change as failure     |

## References

- [Nielsen Norman Group: Ten Usability Heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)
- [Apple Human Interface Guidelines: Tab Bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)
- [WCAG 2.2 Quick Reference](https://www.w3.org/WAI/WCAG22/quickref/)
- [WCAG 2.2 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum)
- [WCAG 2.2 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow)
