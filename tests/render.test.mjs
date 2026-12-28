import { test } from "node:test";
import assert from "node:assert/strict";
import {
  auth,
  nav,
  today,
  activity,
  plan,
  profile,
  waitingProposals,
  workoutForm,
} from "../web/views.mjs";
import {
  activityCollection,
  activityPage,
  latestActivities,
} from "../web/activities.mjs";
import { localDay, weekStart } from "../web/domain.mjs";
const d = {
  me: { id: "a", name: "<script>bad</script>", email: "a@invalid.test" },
  pair: null,
  workouts: [],
  weights: [],
  dates: [],
  meals: [],
  checkins: [],
  encouragements: [],
  routines: [],
};
test("all four screens render empty accounts safely and do not render unescaped identity", () => {
  for (const render of [today, activity, plan, profile]) {
    const html = render(d);
    assert.ok(html.includes("h1"));
    assert.doesNotMatch(html, /<script>bad<\/script>/);
  }
  assert.match(auth("signup"), /name="password"/);
  assert.doesNotMatch(today(d), /name="shared"/);
  const navigation = nav("today");
  for (const label of ["Today", "Activity", "Plan", "Profile"])
    assert.ok(navigation.includes(label));
});
test("account confirmation and recovery views provide the required forms and neutral email instructions", () => {
  assert.match(auth("login"), /data-action="recover-mode"/);
  assert.match(auth("login"), /name="remember" checked/);
  assert.match(auth("login"), /Open as Web App/);
  assert.match(auth("verify"), /data-form="verify-email"/);
  assert.match(auth("verify"), /autocomplete="current-password"/);
  assert.match(auth("recover"), /data-form="recover"/);
  assert.match(
    auth("recover-sent"),
    /If the address belongs to a verified account/,
  );
  const reset = auth("reset");
  assert.match(reset, /data-form="reset-password"/);
  assert.match(reset, /name="passwordConfirmation"/);
  assert.match(reset, /minlength="12"/);
  assert.doesNotMatch(reset, /name="token"/);
});
test("paired view defaults workout sharing off and never renders another weight", () => {
  const paired = {
    ...d,
    pair: {
      id: "p",
      partner: { id: "b", name: "B" },
      goalDays: 2,
      connectedDays: [],
    },
    weights: [{ kg: 88, date: "2026-12-27" }],
  };
  assert.match(activity(paired), /type="checkbox" name="shared">/);
  assert.doesNotMatch(plan(paired), /88 kg/);
  assert.match(plan(paired), /connected days/);
  assert.match(activity(paired), /Weight · only for you/);
});
test("display controls and time-zone sharing are presented without exposing private activity", () => {
  const paired = {
    ...d,
    me: {
      ...d.me,
      timeZone: "Europe/Berlin",
      timeZoneShared: false,
    },
    pair: {
      id: "p",
      partner: { id: "b", name: "Partner", timeZone: "Pacific/Auckland" },
    },
    workouts: [
      {
        ownerId: "a",
        kind: "Private workout",
        minutes: 11,
        date: localDay(),
        shared: false,
      },
      {
        ownerId: "b",
        kind: "Shared walk",
        minutes: 25,
        date: localDay(),
        shared: true,
      },
    ],
    dates: [
      {
        id: "date",
        title: "Workout together",
        creatorId: "b",
        minutes: 25,
        date: new Date(Date.now() + 86400000).toISOString(),
        status: "proposed",
      },
    ],
  };
  const home = today(paired);
  assert.match(home, /Shared walk/);
  assert.doesNotMatch(home, /Private workout/);
  assert.match(plan(paired), /Your device/);
  assert.match(plan(paired), /<strong>Partner<\/strong>/);
  const settings = profile(paired, { largeText: true, highContrast: true });
  assert.match(settings, /name="timeZone"[^>]*value="Europe\/Berlin"/);
  assert.match(settings, /name="shared"><span>Share this time zone/);
  assert.match(settings, /name="largeText" checked/);
  assert.match(settings, /name="highContrast" checked/);
});
test("routine privacy management names only the owner's shared entries", () => {
  const paired = {
    ...d,
    pair: { id: "p", partner: { id: "b", name: "Partner" } },
    routines: [
      {
        id: "mine",
        ownerId: "a",
        kind: "food",
        date: "2026-12-01",
        checked: true,
        shared: true,
      },
      {
        id: "private",
        ownerId: "a",
        kind: "rest",
        date: "2026-12-02",
        checked: true,
        shared: false,
      },
      {
        id: "other",
        ownerId: "b",
        kind: "movement",
        date: "2026-12-03",
        checked: true,
        shared: true,
      },
    ],
  };
  const html = profile(paired);
  assert.match(html, /Make Eat mindfully on 2026-12-01 private/);
  assert.match(html, /data-action="routine-revoke-all"/);
  assert.doesNotMatch(html, /data-id="(?:other|private)"/);
  assert.doesNotMatch(profile({ ...paired, routines: [] }), /Routine sharing/);
});
test("the team goal compares each partner with their own weekly goal", () => {
  const date = localDay();
  const paired = {
    ...d,
    me: {
      ...d.me,
      personalGoalMinutes: 40,
      personalGoalShared: true,
      activityResultShared: true,
      weightGoalKg: 84.5,
    },
    pair: {
      id: "p",
      partner: { id: "b", name: "B", reportsGoal: true },
      connectedDays: [],
    },
    workouts: [
      { ownerId: "a", kind: "Running", minutes: 30, date, shared: false },
      { ownerId: "b", kind: "Running", minutes: 25, date, shared: true },
    ],
  };
  const page = plan(paired);
  assert.match(page, /30[^<]*<small>of 40 min/);
  assert.match(page, /On the way/);
  assert.doesNotMatch(page, /25 of|84[,.]5 kg/);
  const reached = (ownerId) => ({
    ownerId,
    kind: "activity",
    week: localDay(weekStart()),
    date,
    shared: true,
  });
  const won = plan({ ...paired, goalResults: [reached("a"), reached("b")] });
  assert.match(won, /Both of you reached your own goal/);
  const silent = { ...paired.pair.partner, reportsGoal: false };
  assert.match(
    plan({ ...paired, pair: { ...paired.pair, partner: silent } }),
    /Not shared/,
  );
  assert.match(profile(paired), /name="shared" checked/);
  assert.match(profile(paired), /name="kg"[^>]+value="84\.5"/);
});
test("Today offers sharing only when paired and displays messages safely", () => {
  assert.doesNotMatch(today(d), /data-action="(nudge|share-open|checkin)"/);
  const paired = {
    ...d,
    pair: { id: "p", partner: { id: "b", name: "B" } },
    encouragements: [
      { ownerId: "a", text: "Own greeting", date: "2026-12-27T12:00:00.000Z" },
      { ownerId: "b", text: "<High Five>", date: "2026-12-27T11:00:00.000Z" },
      {
        ownerId: "b",
        text: "Older greeting",
        date: "2026-12-27T10:00:00.000Z",
      },
    ],
  };
  const html = today(paired);
  assert.match(html, /data-action="share-open"/);
  assert.match(html, /data-form="moment"/);
  assert.match(html, /&lt;High Five&gt;/);
  assert.doesNotMatch(html, /<High Five>/);
});
test("the activity collection filters and prefills only the account owner's editable entries", () => {
  const date = localDay();
  const history = {
    ...d,
    pair: { id: "p", partner: { id: "b", name: "B" } },
    workouts: [
      {
        id: "1",
        ownerId: "a",
        kind: "Running",
        minutes: 35,
        date,
        shared: true,
      },
      {
        id: "2",
        ownerId: "a",
        kind: "Legacy <workout>",
        minutes: 17,
        date: "2020-01-01",
        shared: false,
      },
      {
        id: "3",
        ownerId: "b",
        kind: "Partner workout",
        minutes: 20,
        date,
        shared: true,
      },
    ],
  };
  const all = activityCollection(history);
  assert.doesNotMatch(all, /Partner workout/);
  assert.match(all, /January 2020[\s\S]*Legacy &lt;workout&gt;/);
  assert.doesNotMatch(all, /<workout>/);
  const list = (filter) =>
    activityCollection(history, filter).split('role="status"')[1];
  assert.match(list("shared"), /Running/);
  assert.doesNotMatch(list("shared"), /Legacy/);
  assert.doesNotMatch(list("private"), /Running/);
  assert.doesNotMatch(list("kind:Running"), /Legacy/);
  // A type whose last activity is gone no longer hides the others.
  assert.match(list("kind:Swimming"), /Running[\s\S]*Legacy/);
  // Without a choice to make, no filter is shown.
  assert.doesNotMatch(
    activityCollection({ ...history, workouts: [history.workouts[0]] }),
    /filter-activities/,
  );

  const page = (id, options) =>
    activityPage(history, id, { workoutForm, ...options });
  assert.match(page("1"), /Shared with B\./);
  assert.match(page("1"), /unshare-workout[\s\S]*delete-workout/);
  assert.match(page("2"), /Share with B[\s\S]*Only you can see this activity/);
  assert.match(page("3"), /Not found/);
  const edit = page("2", { editingId: "2" });
  assert.match(edit, /data-form="workout-edit"/);
  assert.match(edit, /<option selected>Legacy &lt;workout&gt;<\/option>/);
  assert.match(edit, /name="minutes"[^>]+value="17"/);
  assert.match(edit, /name="date"[^>]+value="2020-01-01"/);
  assert.doesNotMatch(edit, /name="shared"/);
  assert.doesNotMatch(page("3", { editingId: "3" }), /workout-edit/);
});
test("Profile shows the three latest own activities and leads to all of them", () => {
  const workouts = [1, 2, 3, 4, 5].map((n) => ({
    id: `w${n}`,
    ownerId: n === 5 ? "b" : "a",
    kind: "Running",
    minutes: 30,
    date: `2026-12-0${n}`,
    shared: true,
  }));
  const html = latestActivities({ ...d, workouts });
  assert.deepEqual(
    [...html.matchAll(/#activities\/(\w+)/g)].map(([, id]) => id),
    ["w4", "w3", "w2"],
  );
  assert.match(html, /See all 4</);
  assert.match(latestActivities({ ...d, workouts: [] }), /href="#activity"/);
});
const team = {
  ...d,
  pair: { id: "p", partner: { id: "b", name: "Sam" }, connectedDays: [] },
};
const dayFromNow = (n) => {
  const date = new Date();
  date.setDate(date.getDate() + n);
  return localDay(date);
};
test("registration reflects the server state instead of failing after submission", () => {
  const closed = auth("signup", false, { open: false, codeRequired: false });
  assert.match(closed, /Registration is closed/);
  assert.doesNotMatch(closed, /data-form="register"/);
  assert.match(
    auth("signup", false, { open: true, codeRequired: true }),
    /name="code"[^>]*required/,
  );
  assert.doesNotMatch(
    auth("signup", false, { open: true, codeRequired: false }),
    /name="code"/,
  );
  assert.match(auth("signup"), /Access code \(if required\)/);
});
test("Today shows moods as slim posts and marks the current choice", () => {
  const checkins = [
    { id: "1", ownerId: "a", mood: "together", date: localDay() },
    { id: "2", ownerId: "b", mood: "support", date: localDay() },
  ];
  const page = today({ ...team, checkins });
  assert.match(
    page,
    /post-slim[\s\S]*<strong>Sam<\/strong> I need some support today/,
  );
  assert.match(page, /data-id="together" aria-pressed="true"/);
  assert.match(page, /data-id="support" aria-pressed="false"/);
  assert.match(today(team), /Share with Sam/);
});
test("a repeated date is one proposal, and a cooking date waits for an answer", () => {
  const week = (i) => ({
    id: "w" + i,
    seriesId: "s",
    title: "Run",
    creatorId: "b",
    minutes: 30,
    date: new Date(Date.now() + (1 + i * 7) * 864e5).toISOString(),
    status: "proposed",
  });
  const meal = {
    id: "m",
    title: "Pasta",
    creatorId: "b",
    date: dayFromNow(2),
    startsAt: new Date(Date.now() + 2 * 864e5).toISOString(),
    notes: "https://example.test/pasta <b>",
    state: "undecided",
  };
  const full = { ...team, dates: [week(0), week(1), week(2)], meals: [meal] };
  assert.equal(waitingProposals(full), 2);
  const page = plan(full);
  assert.equal(page.match(/data-action="date-accept"/g).length, 1);
  assert.match(page, /Accept all 3 weeks/);
  assert.match(page, /Later weeks \(2\)/);
  assert.match(page, /<a href="https:\/\/example\.test\/pasta"[^>]*noopener/);
  assert.match(page, /&lt;b&gt;/);
  assert.match(page, /data-action="meal-planned"[^>]*>I&#39;m in/);
  assert.equal(
    waitingProposals({ ...full, meals: [{ ...meal, state: "planned" }] }),
    1,
  );
});
test("a due date can be started or logged, an upcoming one cannot", () => {
  const due = (inMinutes) =>
    plan({
      ...team,
      dates: [
        {
          id: "date",
          title: "Phone walk",
          creatorId: "a",
          minutes: 30,
          date: new Date(Date.now() + inMinutes * 60000).toISOString(),
          status: "accepted",
        },
      ],
    });
  assert.match(due(5), /data-action="date-start"/);
  assert.match(due(5), /<option selected>Walking/);
  assert.doesNotMatch(due(60), /date-start|date-workout/);
});
test("a partner's proposal can be answered from Plan until it expires", () => {
  const proposal = {
    id: "date",
    title: "Phone walk",
    creatorId: "b",
    minutes: 30,
    date: new Date(Date.now() + 864e5).toISOString(),
    status: "proposed",
  };
  assert.match(
    plan({ ...team, dates: [proposal] }),
    /data-action="date-accept"/,
  );
  assert.doesNotMatch(
    plan({ ...team, dates: [{ ...proposal, creatorId: "a" }] }),
    /data-action="date-accept"/,
  );
  assert.equal(waitingProposals({ ...team, dates: [proposal] }), 1);
  assert.match(nav("today", 1), /1 proposal<|1 proposal to answer/);
  assert.doesNotMatch(nav("today"), /to answer/);
  const expired = {
    ...proposal,
    date: new Date(Date.now() - 864e5).toISOString(),
  };
  const plans = plan({ ...team, dates: [expired] });
  assert.match(plans, /Not confirmed/);
  assert.match(plans, /Past workout dates \(1\)/);
  assert.doesNotMatch(plans, /data-action="date-accept"/);
});
test("each tab answers one question", () => {
  const date = localDay();
  const full = {
    ...team,
    pair: { ...team.pair, reunionDate: dayFromNow(3) },
    workouts: [
      {
        id: "1",
        ownerId: "a",
        kind: "Running",
        minutes: 20,
        date,
        shared: true,
      },
      {
        id: "2",
        ownerId: "b",
        kind: "Cycling",
        minutes: 40,
        date,
        shared: true,
      },
    ],
  };
  const [home, own, ahead] = [today(full), activity(full), plan(full)];
  assert.match(home, /Running[\s\S]*Cycling|Cycling[\s\S]*Running/);
  assert.match(home, /<strong>3<\/strong> days until/);
  assert.doesNotMatch(home, /name="minutes"|start-recording/i);
  assert.match(own, /data-action="start-recording"/);
  assert.doesNotMatch(own, /Sam's|40 <small>min/);
  assert.match(ahead, /3 <small>days/);
  assert.match(ahead, /Team goal/);
  assert.doesNotMatch(ahead, /class="post"|start-recording/);
});
test("cooking dates list upcoming plans before past ones", () => {
  const meal = (title, date) => ({ id: title, creatorId: "a", title, date });
  const plans = plan({
    ...team,
    meals: [
      meal("Later", dayFromNow(5)),
      meal("Soon", dayFromNow(1)),
      meal("Old", dayFromNow(-5)),
    ],
  });
  assert.ok(plans.indexOf("Soon") < plans.indexOf("Later"));
  assert.ok(plans.indexOf("Later") < plans.indexOf("Past cooking dates (1)"));
  assert.ok(plans.indexOf("Past cooking dates (1)") < plans.indexOf("Old"));
});
test("a new activity starts with the most recently used type", () => {
  const history = [
    { ownerId: "b", kind: "Swimming", minutes: 5, date: dayFromNow(0) },
    { ownerId: "a", kind: "Cycling", minutes: 5, date: dayFromNow(-1) },
    { ownerId: "a", kind: "Running", minutes: 5, date: dayFromNow(-2) },
  ];
  assert.match(
    activity({ ...team, workouts: history }),
    /value="Cycling" data-record-kind checked/,
  );
});
test("Profile leads with own activity and shows current settings without opening them", () => {
  const date = localDay();
  const paired = {
    ...d,
    me: { ...d.me, name: "<Alex>", personalGoalMinutes: 150 },
    pair: { id: "p", partner: { id: "b", name: "Partner" } },
    workouts: [
      { ownerId: "a", kind: "Running", minutes: 75, meters: 10250, date },
      { ownerId: "a", kind: "Swimming", minutes: 90, date: "2020-01-01" },
      { ownerId: "b", kind: "Cycling", minutes: 300, meters: 90000, date },
    ],
  };
  const html = profile(paired, { largeText: true });
  assert.doesNotMatch(html, /<Alex>/);
  assert.match(html, /Activities<\/dt><dd class="value">1</);
  assert.match(html, /1<small>h<\/small> 15<small>m/);
  assert.match(html, /Swimming · 1 Jan/);
  assert.match(html, /10\.25 <small>km/);
  assert.match(html, /Most active week/);
  assert.doesNotMatch(html, /90\.00/);
  assert.match(
    html,
    /Weekly activity<\/span><span class="setting-value">150 min/,
  );
  assert.match(html, /Display<\/span><span class="setting-value">Larger text/);
  assert.match(html, /data-action="show-setup"/);
  assert.doesNotMatch(profile({ ...d, workouts: [] }), /Your bests/);
});
