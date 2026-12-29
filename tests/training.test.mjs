import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.mjs";
import { drawings } from "../web/exercise-poses.mjs";
import { areas, equipment, exercises, places } from "../web/exercises.mjs";
import {
  adjust,
  dayChoices,
  isTrainingPlan,
  levels,
  minuteChoices,
  nextTime,
  nextWorkout,
  otherVersion,
  replaceItem,
  trainingProgress,
} from "../web/training.mjs";
import { drawing, figure, phaseAt } from "../web/figure.mjs";
import { dateKind } from "../web/views.mjs";
import { finishedEntries, parseWorkout } from "../web/trainer.mjs";
import {
  enteredTraining,
  trainingDetails,
  trainingSection,
  trainingStart,
} from "../web/training-view.mjs";

const plan = (changes = {}) => ({
  days: 3,
  minutes: 30,
  level: "some",
  equipment: [],
  avoid: [],
  started: "2026-03-02",
  ...changes,
});
const now = new Date(2026, 2, 11, 12);
const session = (date, day, ...entries) => ({
  date,
  day,
  createdAt: date + "T10:00:00.000Z",
  entries: entries.map(([exercise, reps, feel, more = {}]) => ({
    exercise,
    reps,
    target: more.target ?? reps,
    feel,
    ...(more.kg ? { kg: more.kg } : {}),
  })),
});
const find = (workout, id) => workout.items.find((x) => x.exercise === id);
const subsets = (keys) =>
  keys.reduce((all, key) => [...all, ...all.map((x) => [...x, key])], [[]]);

test("every setting gives a complete workout without excluded movements", () => {
  for (const place of Object.keys(places))
    for (const days of dayChoices)
      for (const minutes of minuteChoices)
        for (const level of Object.keys(levels))
          for (const gear of subsets(Object.keys(equipment)))
            for (const avoid of subsets(Object.keys(areas))) {
              const settings = plan({
                days,
                minutes,
                level,
                equipment: gear,
                avoid,
                place,
              });
              assert.ok(isTrainingPlan(settings));
              const history = [];
              for (let i = 0; i < days; i++) {
                const workout = nextWorkout(settings, history, { now });
                const ids = workout.items.map((x) => x.exercise);
                const label = JSON.stringify({ settings, ids });
                assert.ok(ids.length >= 4, label);
                assert.equal(new Set(ids).size, ids.length, label);
                assert.ok(workout.minutes <= minutes + 2, label);
                for (const id of ids) {
                  const { needs, avoid: strains, gym } = exercises[id];
                  assert.ok(!gym || place === "gym", label);
                  assert.ok(!needs || gear.includes(needs), label);
                  assert.ok(!strains.some((x) => avoid.includes(x)), label);
                }
                history.push(
                  session(
                    "2026-03-1" + i,
                    workout.day,
                    ...workout.items.map((x) => [x.exercise, x.sets, "right"]),
                  ),
                );
              }
              assert.equal(
                new Set(history.map((x) => x.day)).size,
                Math.min(days, days === 3 ? 2 : days),
              );
            }
});

test("the next workout builds on the last one", () => {
  const after = (...entry) =>
    nextWorkout(
      plan(),
      [
        session("2026-03-09", "full-b", ["bird-dog", [8, 8, 8], "right"]),
        session("2026-03-07", "full-a", entry),
      ],
      { now },
    );
  assert.deepEqual(
    find(after("squat", [10, 10, 10], "easy"), "squat").sets,
    [11, 11, 11],
  );
  assert.deepEqual(
    find(after("squat", [10, 10, 9], "right"), "squat").sets,
    [10, 10, 10],
  );
  assert.deepEqual(
    find(after("squat", [10, 9, 8], "hard"), "squat").sets,
    [10, 9, 8],
  );
  // The top of the range leads to the harder version, unless it was hard.
  assert.deepEqual(
    find(after("squat", [15, 15, 15], "right"), "pause-squat").sets,
    [8, 8, 8],
  );
  assert.ok(find(after("squat", [15, 15, 15], "hard"), "squat"));
  // A held exercise grows in steps of five seconds.
  const [held] = nextTime(
    plan(),
    [
      {
        exercise: "plank",
        reps: [20, 20, 20],
        target: [20, 20, 20],
        feel: "easy",
      },
    ],
    [],
    now,
  );
  assert.deepEqual(held.sets, [25, 25, 25]);
});

test("two hard workouts below the goal lead to an easier version", () => {
  const hard = ["push-up", [4, 3, 3], "hard", { target: [6, 6, 6] }];
  const history = [
    session("2026-03-09", "full-b", ["bird-dog", [8], "right"]),
    session("2026-03-07", "full-a", hard),
    session("2026-03-03", "full-a", hard),
  ];
  assert.deepEqual(
    find(nextWorkout(plan(), history, { now }), "knee-push-up").sets,
    [9, 9, 9],
  );
  // The harder version waits until the easier one feels easy.
  const top = {
    exercise: "knee-push-up",
    reps: [12, 12, 12],
    target: [12, 12, 12],
  };
  const next = (feel) =>
    nextTime(plan(), [{ ...top, feel }], history, now)[0].exercise;
  assert.equal(next("right"), "knee-push-up");
  assert.equal(next("easy"), "push-up");
});

test("weights, breaks and long runs change the goals", () => {
  const settings = plan({ equipment: ["weights"] });
  const row = (reps, date = "2026-03-07") => [
    session(date, "full-a", ["row", reps, "right", { kg: 8 }]),
    session(date, "full-b", ["bird-dog", [8], "right"]),
  ];
  const next = (history, options) =>
    find(nextWorkout(settings, history, { now, ...options }), "row") ??
    nextTime(settings, [history[0].entries[0]], [], now)[0];
  assert.deepEqual(next(row([10, 10, 10])).kg, 8);
  assert.match(next(row([15, 15, 15])).why, /more weight/);
  assert.deepEqual(next(row([15, 15, 15])).sets, [8, 8, 8]);
  const paused = [
    session("2026-02-10", "full-b", ["bird-dog", [10, 10, 10], "easy"]),
    session("2026-02-08", "full-a", ["squat", [10, 10, 10], "easy"]),
  ];
  const back = find(nextWorkout(plan(), paused, { now }), "squat");
  assert.deepEqual(back.sets, [8, 8, 8]);
  assert.match(back.why, /break/);
  const run = [{ kind: "Running", date: "2026-03-10", minutes: 70 }];
  const legs = nextWorkout(plan(), [], { now, activities: run }).items[0];
  assert.equal(legs.sets.length, 2);
  assert.match(legs.why, /long run/);
});

test("weights in the gym grow and shrink with the feedback", () => {
  const gym = plan({ place: "gym" });
  const press = (reps, feel, more) =>
    nextTime(
      gym,
      [
        {
          exercise: "chest-press",
          reps,
          target: more?.target ?? reps,
          feel,
          kg: 50,
        },
      ],
      more?.before ?? [],
      now,
    )[0];
  const first = nextWorkout(gym, [], { now }).items[0];
  assert.deepEqual(
    [first.exercise, first.kg, first.first],
    ["leg-press", 70, true],
  );
  const goal = ({ sets, kg }) => [sets, kg];
  assert.deepEqual(goal(press([9, 9, 9], "right")), [[10, 9, 9], 50]);
  assert.deepEqual(goal(press([12, 12, 12], "right")), [[8, 8, 8], 55]);
  assert.deepEqual(goal(press([9, 9, 9], "hard")), [[9, 9, 9], 50]);
  const target = [8, 8, 8];
  const before = [
    session("2026-03-08", "full-a", [
      "chest-press",
      [6, 6, 6],
      "hard",
      { kg: 50, target },
    ]),
  ];
  assert.deepEqual(goal(press([6, 6, 6], "hard", { before, target })), [
    [8, 8, 8],
    45,
  ]);
  // More weight on an assisted machine is more help.
  const [pull] = nextTime(
    gym,
    [
      {
        exercise: "assisted-pull-up",
        reps: [12, 12],
        target: [12, 12],
        feel: "right",
        kg: 30,
      },
    ],
    [],
    now,
  );
  assert.equal(pull.kg, 25);
  // Experienced people get free weights first, and the place decides about machines.
  assert.equal(
    nextWorkout({ ...gym, level: "regular" }, [], { now }).items[0].exercise,
    "barbell-squat",
  );
  assert.equal(nextWorkout(plan(), [], { now }).items[0].exercise, "squat");
});

test("feedback during an exercise changes the sets that are left", () => {
  const item = (exercise, sets, done, kg) => ({ exercise, sets, done, kg });
  const less = adjust(plan(), item("squat", [10, 10, 10], [10]), "reps");
  assert.deepEqual(less.items[0].sets, [10, 8, 8]);
  assert.match(less.message, /8 reps/);
  assert.deepEqual(finishedEntries(less), [
    { exercise: "squat", reps: [10], target: [10], feel: "hard" },
  ]);
  const more = adjust(plan(), item("squat", [10, 10, 10], [10]), "easy");
  assert.deepEqual(more.items[0].sets, [10, 12, 12]);
  // Too hard leads to an easier version, and the finished sets stay.
  const [old, version] = adjust(
    plan(),
    item("push-up", [6, 6, 6], [6]),
    "hard",
  ).items;
  assert.deepEqual([old.exercise, old.sets], ["push-up", [6]]);
  assert.equal(version.exercise, "knee-push-up");
  assert.equal(version.sets.length, 2);
  const gym = plan({ place: "gym" });
  const weight = (feel) =>
    adjust(gym, item("leg-press", [8, 8], [], 80), feel).items[0];
  assert.deepEqual([weight("hard").kg, weight("hard").sets], [70, [8, 8]]);
  assert.equal(weight("easy").kg, 90);
  // The higher weight is the answer, so next time does not add to it again.
  assert.equal(weight("easy").feel, "right");
  assert.equal(weight("reps").kg, 80);
  // An empty bar cannot get lighter.
  const bar = adjust(gym, item("bench-press", [8, 8], [], 20), "hard").items[0];
  assert.deepEqual([bar.kg, bar.sets], [20, [6, 6]]);
});

test("exercises can be replaced for today or left out for good", () => {
  const gym = plan({ place: "gym" });
  const { items } = nextWorkout(gym, [], { now });
  const names = [];
  for (let i = 0; i < 4; i++) {
    items[0] = replaceItem(gym, [], items, 0, now);
    names.push(items[0].exercise);
  }
  assert.deepEqual(names, [
    "barbell-squat",
    "leg-extension",
    "dumbbell-lunge",
    "leg-press",
  ]);
  const without = plan({ level: "regular", excluded: ["push-up"] });
  const workout = nextWorkout(plan({ level: "regular" }), [], { now }).items;
  const index = workout.findIndex((x) => x.exercise === "push-up");
  assert.equal(
    replaceItem(without, [], workout, index, now).exercise,
    "knee-push-up",
  );
  assert.ok(!find(nextWorkout(without, [], { now }), "push-up"));
  const nothing = plan({ excluded: Object.keys(exercises) });
  assert.deepEqual(nextWorkout(nothing, [], { now }).items, []);
  assert.equal(replaceItem(nothing, [], workout, index, now), null);
  const d = {
    me: { id: "a" },
    workouts: [],
    training: { plan: nothing, sessions: [] },
  };
  assert.match(trainingSection(d, now), /You left out every exercise/);
  assert.equal(trainingStart(d, now), "");
});

test("versions and progress", () => {
  assert.equal(otherVersion(plan(), "push-up", -1), "knee-push-up");
  assert.equal(otherVersion(plan(), "pause-push-up", 1), null);
  assert.equal(otherVersion(plan(), "wall-push-up", -1), null);
  const sessions = [
    session("2026-03-09", "full-a", ["squat", [8], "right"]),
    session("2026-03-05", "full-b", ["squat", [8], "right"]),
  ];
  assert.deepEqual(trainingProgress(plan(), sessions, now), {
    week: 2,
    finished: false,
    done: 1,
    goal: 3,
  });
  assert.ok(
    trainingProgress(plan({ started: "2026-01-20" }), [], now).finished,
  );
});

test("every exercise is drawn and stays inside the picture", () => {
  assert.deepEqual(Object.keys(drawings), Object.keys(exercises));
  for (const [id, { reps, hold, needs, avoid }] of Object.entries(exercises)) {
    assert.ok(reps[0] < reps[1], id);
    assert.ok(!needs || needs in equipment, id);
    assert.ok(
      avoid.every((area) => area in areas),
      id,
    );
    const x = { ...exercises[id], ...drawings[id] };
    for (let ms = 0; ms < 8000; ms += 250) {
      const markup = drawing(x, phaseAt(x, ms));
      assert.doesNotMatch(markup, /NaN|undefined/, id);
      for (const [, path] of markup.matchAll(/d="M([^"HVZ]+)"/g)) {
        const numbers = path.trim().split(/\s+/).map(Number);
        numbers.forEach((n, i) =>
          i % 2
            ? assert.ok(n > -26 && n < 166, `${id} y ${n}`)
            : assert.ok(n > 0 && n < 240, `${id} x ${n}`),
        );
      }
    }
    assert.match(figure(id), new RegExp(`data-figure="${id}"`));
    assert.equal(typeof (hold ?? false), "boolean");
  }
});

function person(store, name) {
  const account = {
    name,
    email: `${name}@example.invalid`,
    password: "test-password-123",
  };
  const { token } = store.register(account);
  store.verifyEmail({ token, password: account.password });
  const uid = store.authenticate(store.login(account).token);
  const view = () => store.dashboard(uid);
  const send = (path, body = {}, verb = "POST") =>
    store.mutate(
      uid,
      uid,
      view().pair?.id ?? "none",
      "/api" + path,
      verb,
      body,
    );
  return { view, send, exported: () => store.exportOwn(uid) };
}
const refused = (work, status = 400) => assert.throws(work, { status });

test("the plan and its workouts are saved for their owner only", (t) => {
  t.mock.timers.enable({
    now: Date.parse("2026-03-11T12:00:00Z"),
    apis: ["Date"],
  });
  const store = openStore(":memory:");
  t.after(() => store.close());
  const [a, b] = [person(store, "a"), person(store, "b")];
  const { started: _, ...settings } = plan({ equipment: ["band"] });
  assert.deepEqual(a.view().training, { plan: null, sessions: [] });
  a.send("/training-plan", { ...settings, date: "2026-03-11" });
  b.send("/pair/join", { code: a.send("/pair/invite").code });
  assert.deepEqual(a.view().training.plan, {
    ...settings,
    started: "2026-03-11",
    place: "home",
    excluded: [],
  });
  assert.equal(b.view().training.plan, null);

  const workout = {
    id: "a".repeat(32),
    kind: "Strength training",
    minutes: 28,
    date: "2026-03-11",
    shared: true,
    training: {
      day: "full-a",
      entries: [
        { exercise: "squat", reps: [10, 9], target: [10, 10], feel: "right" },
      ],
    },
  };
  a.send("/workouts", workout);
  a.send("/workouts", workout);
  assert.equal(a.view().training.sessions.length, 1);
  assert.deepEqual(
    a.view().training.sessions[0].entries,
    workout.training.entries,
  );
  assert.equal(a.exported().training.sessions.length, 1);
  assert.equal(b.view().workouts.length, 1);
  assert.doesNotMatch(JSON.stringify(b.view()), /squat|full-a/);

  const broken = (training) =>
    refused(() =>
      a.send("/workouts", { ...workout, id: "b".repeat(32), training }),
    );
  const [entry] = workout.training.entries;
  broken(null);
  broken({ day: "constructor", entries: [entry] });
  broken({ day: "full-a", entries: [] });
  for (const change of [
    { exercise: "toString" },
    { reps: [10] },
    { reps: [10, -1] },
    { feel: "constructor" },
    { kg: 0 },
  ])
    broken({ day: "full-a", entries: [{ ...entry, ...change }] });
  assert.equal(a.view().workouts.length, 1);
  for (const change of [
    { days: 5 },
    { minutes: 25 },
    { level: "toString" },
    { equipment: ["rope"] },
    { avoid: ["knees", "knees"] },
    { place: "constructor" },
    { date: "2026-04-01" },
    { restart: "yes" },
  ])
    refused(() =>
      a.send("/training-plan", { ...settings, date: "2026-03-11", ...change }),
    );

  // Excluded exercises stay out until they are allowed again, also in a new plan.
  a.send("/workouts", {
    ...workout,
    id: "c".repeat(32),
    training: { ...workout.training, excluded: ["push-up"] },
  });
  a.send("/training-exclusions", { exercises: ["squat"], excluded: true });
  a.send("/training-exclusions", { exercises: ["squat"], excluded: true });
  const left = () => a.view().training.plan.excluded;
  assert.deepEqual(left(), ["push-up", "squat"]);
  assert.deepEqual(a.exported().training.excluded, ["push-up", "squat"]);
  a.send("/training-exclusions", { exercises: ["squat"], excluded: false });
  for (const body of [
    { exercises: ["toString"], excluded: true },
    { exercises: "squat", excluded: true },
    { exercises: ["squat"] },
  ])
    refused(() => a.send("/training-exclusions", body));
  a.send("/workouts/" + "c".repeat(32), {}, "DELETE");
  a.send("/training-plan", { ...settings, place: "gym", date: "2026-03-11" });
  assert.equal(a.view().training.plan.place, "gym");
  assert.deepEqual(left(), ["push-up"]);

  // Changed settings keep the start, a restart moves it, removing keeps the workouts.
  t.mock.timers.setTime(Date.parse("2026-03-13T12:00:00Z"));
  a.send("/training-plan", { ...settings, days: 2, date: "2026-03-13" });
  assert.equal(a.view().training.plan.started, "2026-03-11");
  a.send("/training-plan", { ...settings, restart: true, date: "2026-03-13" });
  assert.equal(a.view().training.plan.started, "2026-03-13");
  a.send("/training-plan", {}, "DELETE");
  assert.equal(a.view().training.plan, null);
  assert.equal(a.view().training.sessions.length, 1);
  a.send("/workouts/" + a.view().training.sessions[0].workoutId, {}, "DELETE");
  assert.deepEqual(a.view().training.sessions, []);
});

test("Plan and Activity show the next workout and its reasons", () => {
  const d = {
    me: { id: "a" },
    workouts: [],
    training: { plan: null, sessions: [] },
  };
  assert.match(trainingSection(d, now), /Create my plan/);
  assert.equal(trainingStart(d, now), "");
  d.training.plan = plan();
  const html = trainingSection(d, now);
  assert.match(html, /Week 2 of 6 · 0 of 3 workouts this week/);
  assert.match(html, /class="primary full" data-action="training-start"/);
  assert.match(html, /3 × 8 reps/);
  assert.match(html, /First time\. ZWEI starts light/);
  // Activity keeps its own orange button for recording.
  assert.doesNotMatch(trainingStart(d, now), /primary/);
  d.training.sessions = ["09", "10", "11"].map((day, i) => ({
    ...session("2026-03-" + day, "full-a", ["squat", [11, 10], "right"]),
    workoutId: "w" + i,
  }));
  const complete = trainingSection(d, now);
  assert.match(complete, /Your week is complete/);
  assert.doesNotMatch(complete, /class="primary/);
  assert.match(trainingDetails(d, "w1"), /11, 10 reps · Just right/);
  assert.equal(trainingDetails(d, "other"), "");
  d.training.plan = plan({ started: "2026-01-05" });
  assert.match(trainingSection(d, now), /training-continue/);
  assert.deepEqual(
    enteredTraining({
      days: "2",
      minutes: "20",
      level: "new",
      "equipment-band": "on",
      "avoid-knees": "on",
      place: "gym",
    }),
    {
      days: 2,
      minutes: 20,
      level: "new",
      equipment: ["band"],
      avoid: ["knees"],
      place: "gym",
    },
  );
});

test("a shared date starts the own workout of each person", () => {
  const d = {
    me: { id: "a" },
    pair: { partner: { id: "b", name: "Sam" } },
    workouts: [],
    training: { plan: plan(), sessions: [] },
  };
  assert.equal(
    dateKind(d, { title: "Training together" }),
    "Strength training",
  );
  assert.match(trainingSection(d, now), /Train at the same time as Sam/);
  assert.doesNotMatch(
    trainingSection({ ...d, pair: null }, now),
    /Train at the same time/,
  );
});

test("an interrupted workout continues only for its owner", () => {
  const workout = {
    id: "c".repeat(32),
    actorId: "a",
    plan: plan(),
    sessions: [],
    startedAt: 1,
    day: "full-a",
    title: "Full body A",
    index: 0,
    items: [
      { exercise: "squat", sets: [8, 8], done: [8], why: "" },
      { exercise: "push-up", sets: [5, 5], done: [], why: "" },
    ],
  };
  const read = (changes, actor = "a") =>
    parseWorkout(JSON.stringify({ ...workout, ...changes }), actor);
  assert.deepEqual(read({}), workout);
  assert.equal(read({}, "b"), null);
  assert.equal(read({ index: 3 }), null);
  assert.equal(read({ day: "other" }), null);
  assert.equal(read({ items: [] }), null);
  assert.equal(
    read({ items: [{ exercise: "unknown", sets: [1], done: [] }] }),
    null,
  );
  assert.equal(parseWorkout("broken", "a"), null);
  assert.equal(parseWorkout(null, "a"), null);
  assert.deepEqual(finishedEntries(workout), [
    { exercise: "squat", reps: [8], target: [8], feel: "right" },
  ]);
});
