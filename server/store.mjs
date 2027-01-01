import { DatabaseSync } from "node:sqlite";
import { habits, migrateHabits, routineKinds } from "./habits.mjs";
import { randomBytes } from "node:crypto";

import {
  fail,
  validate,
  text,
  number,
  day,
  activityDay,
  instant,
  planDay,
  timeZone,
  submissionId,
  pastInstant,
} from "./validation.mjs";
import { sha, hashPassword, matching, now, id } from "./primitives.mjs";
import { accounts } from "./accounts.mjs";
import { migrateBase } from "./schema.mjs";
import { migrateTracks, parseTrack } from "./tracks.mjs";
import { foodStore, migrateFoods } from "./foods.mjs";
import { goalStore, migrateGoals } from "./goals.mjs";
import { dateStore } from "./dates.mjs";
import { migrateReactions, reactionStore } from "./reactions.mjs";
import { migratePush, pushStore } from "./push.mjs";
import { migrateSignIns, signInStore } from "./sign-ins.mjs";
import { importStore, migrateImports } from "./imports.mjs";
import { mealPostStore, migrateMealPosts } from "./meal-posts.mjs";
import { migrateRecipes, recipeStore } from "./recipes.mjs";
import { caloriePlanStore, migrateCaloriePlans } from "./calorie-plans.mjs";
import {
  mealPlanStore,
  migrateMealPlans,
  savedMealStore,
} from "./meal-plans.mjs";
import { cheatDayStore, migrateCheatDays } from "./cheat-days.mjs";
import { migrateTraining, parseTraining, trainingStore } from "./training.mjs";
import { migrateTogether, togetherPath, togetherStore } from "./together.mjs";
import {
  migratePhotos,
  morePhotoIds,
  parsePhoto,
  parsePhotos,
  photoStore,
  profilePhotoPath,
  withPhotoIds,
  workoutPhotoPath,
} from "./photos.mjs";
export { HttpError } from "./validation.mjs";

const highFiveText = "High Five! 🙌";
const nudgeText = "Thinking of you 👋";
const moreOfMessage = morePhotoIds(
  "message_more_photos",
  "message_id",
  "encouragements.id",
);
export function openStore(
  filename,
  { registrationCode, production = false, photoStorage, onNews } = {},
) {
  const db = new DatabaseSync(filename);
  migrateBase(db);
  const query = (sql, ...args) => db.prepare(sql).all(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  migrateHabits(db);
  migrateTracks(db);
  migrateFoods(db);
  migrateGoals(db);
  migratePhotos(db);
  migrateMealPosts(db);
  migrateReactions(db);
  migratePush(db);
  migrateSignIns(db);
  migrateImports(db);
  migrateRecipes(db);
  migrateCheatDays(db);
  migrateMealPlans(db);
  migrateTraining(db);
  migrateCaloriePlans(db);
  migrateTogether(db);
  const habitStore = habits({ query, one, run });
  const goals = goalStore({
    query,
    one,
    run,
    personalGoals: habitStore.personalGoals,
  });
  const transaction = (action) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = action();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const getPair = (userId) =>
    one("SELECT pair_id AS id FROM members WHERE user_id=?", userId)?.id ??
    null;
  const ensureContext = (uid, actor, pairHeader) => {
    const pairId = getPair(uid);
    if (actor !== uid || pairHeader !== (pairId ?? "none"))
      fail(409, "Account or pairing changed. Please try again.");
    return pairId;
  };
  const requirePair = (pairId) => {
    if (!pairId) fail(409, "Connect with a partner first");
    return pairId;
  };
  // Inserts one row per submission. A repeated identical submission, for example after
  // a lost response, succeeds without creating a duplicate entry.
  const createOnce = (table, requestedId, row, initial = {}) => {
    const rowId = requestedId === undefined ? id() : submissionId(requestedId);
    const existing =
      requestedId === undefined
        ? null
        : one(`SELECT * FROM ${table} WHERE id=?`, rowId);
    if (existing) {
      if (Object.entries(row).some(([key, value]) => existing[key] !== value))
        fail(409, "This entry was already saved with different details.");
      return null;
    }
    const values = {
      ...row,
      ...(typeof initial === "function" ? initial() : initial),
    };
    const columns = Object.keys(values);
    run(
      `INSERT INTO ${table}(id,${columns.join(",")}) VALUES(?${",?".repeat(columns.length)})`,
      rowId,
      ...Object.values(values),
    );
    return rowId;
  };
  const foods = foodStore({ query, one, run, createOnce });
  const photos = photoStore({ query, one, run, limit: photoStorage });
  const mealPosts = mealPostStore({ query, one, run, createOnce, photos });
  const reactions = reactionStore({ query, one, run, createOnce });
  const together = togetherStore({ query, one, run, createOnce });
  const dates = dateStore({ query, one, run, createOnce });
  const push = pushStore({ query, one, run });
  const signIns = signInStore({ query, one, run });
  const imports = importStore({ one, run });
  const recipes = recipeStore({ query, one, run });
  const caloriePlans = caloriePlanStore({ one, run });
  const cheatDays = cheatDayStore({ query, one, run });
  const savedMeals = savedMealStore({ query, one, run, createOnce });
  const mealPlans = mealPlanStore({ query, one, run, createOnce, mealPosts });
  const training = trainingStore({ query, one, run });
  const user = (value) => {
    const row = one(
      `SELECT u.id,u.name,u.email,u.email_verified_at AS emailVerifiedAt,
       p.time_zone AS timeZone,COALESCE(p.setup_complete,1) AS setupComplete,
       p.time_zone_pair_id IS NOT NULL AS timeZoneShared,f.photo_id AS photoId
       FROM users u LEFT JOIN profile_preferences p ON p.user_id=u.id
       LEFT JOIN profile_photos f ON f.user_id=u.id WHERE u.id=?`,
      value,
    );
    return {
      ...row,
      setupComplete: Boolean(row.setupComplete),
      timeZoneShared: Boolean(row.timeZoneShared),
    };
  };
  const {
    register,
    login,
    verifyEmail,
    requestRecovery,
    resetPassword,
    authenticate,
    renewSession,
    logout,
  } = accounts({
    one,
    run,
    transaction,
    registrationCode,
    production,
    signIns,
  });
  // An invite's plaintext is returned at creation only; no recoverable secret is stored.
  const workoutRows = (uid, pairId) => {
    const fields =
      "id,user_id AS ownerId,kind,minutes,date,pair_id IS NOT NULL AS shared,seconds,meters,created_at AS createdAt,note";
    const imported =
      "id IN (SELECT workout_id FROM workout_imports) AS imported";
    const source =
      "workouts LEFT JOIN workout_tracks ON workout_tracks.workout_id=id";
    const photoIds = photos.ofWorkouts(uid, pairId);
    const links = together.states(pairId);
    const ownRows = goals.withEnergy(
      uid,
      query(
        `SELECT ${fields},${imported},route IS NOT NULL AS hasRoute,kcal FROM ${source} LEFT JOIN workout_energy ON workout_energy.workout_id=id WHERE user_id=? ORDER BY date DESC,id LIMIT 500`,
        uid,
      ),
    );
    const partnerRows = pairId
      ? query(
          `SELECT ${fields} FROM ${source} WHERE pair_id=? AND user_id<>? ORDER BY date DESC,id LIMIT 500`,
          pairId,
          uid,
        )
      : [];
    return [...ownRows, ...partnerRows]
      .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
      .map((w) => ({
        ...w,
        shared: Boolean(w.shared),
        photoIds: photoIds.get(w.id) ?? [],
        photoId: photoIds.get(w.id)?.[0] ?? null,
        togetherId: links.get(w.id)?.id ?? null,
        together: links.get(w.id)?.state ?? null,
      }));
  };
  // Aggregate every recorded minute in the relevant 8-week period, independent of bounded history lists.
  const activityTotals = (uid, pairId) =>
    query(
      `SELECT user_id AS ownerId,date,SUM(minutes) AS minutes,pair_id IS NOT NULL AS shared
    FROM workouts WHERE date>=? AND (user_id=? OR pair_id=?) GROUP BY user_id,date,pair_id ORDER BY date`,
      new Date(Date.now() - 70 * 864e5).toISOString().slice(0, 10),
      uid,
      pairId,
    ).map((w) => ({ ...w, shared: Boolean(w.shared) }));
  const weightRows = (uid) =>
    query(
      "SELECT id,grams/1000.0 AS kg,date FROM weights WHERE user_id=? ORDER BY date DESC,id LIMIT 500",
      uid,
    );
  function dashboard(uid) {
    const pairId = getPair(uid);
    const partner = pairId
      ? one(
          `SELECT u.id,u.name,CASE WHEN p.time_zone_pair_id=m.pair_id THEN p.time_zone END AS timeZone,f.photo_id AS photoId
           FROM users u JOIN members m ON m.user_id=u.id
           LEFT JOIN profile_photos f ON f.user_id=u.id
           LEFT JOIN profile_preferences p ON p.user_id=u.id WHERE m.pair_id=? AND u.id<>?`,
          pairId,
          uid,
        )
      : null;
    const pair = pairId
      ? {
          ...one(
            "SELECT id,reunion_date AS reunionDate,goal_updated_at AS goalUpdatedAt FROM pairs WHERE id=?",
            pairId,
          ),
          goalDays: habitStore.dayGoal(pairId),
          connectedDays: habitStore.connectedDays(pairId),
          partner: {
            ...partner,
            sharedGoalMinutes: habitStore.sharedPersonalGoal(
              partner.id,
              pairId,
            ),
            reportsGoal: goals.reports(partner.id, pairId),
          },
        }
      : null;
    return {
      me: {
        ...user(uid),
        ...habitStore.personalGoals(uid),
        ...goals.own(uid),
      },
      pair,
      workouts: workoutRows(uid, pairId),
      activityTotals: activityTotals(uid, pairId),
      togetherMatches: together.matches(uid, pairId),
      weights: weightRows(uid),
      foods: foods.list(uid),
      mealPosts: mealPosts.list(uid, pairId),
      nutritionGoal: mealPosts.goal(uid),
      caloriePlan: caloriePlans.get(uid),
      cheatDays: cheatDays.list(uid),
      savedMeals: savedMeals.list(uid),
      mealPlan: mealPlans.list(uid),
      training: training.of(uid),
      recipeTastes: recipes.tastes(uid),
      foodPreferences: recipes.preferences(uid),
      workoutImport: imports.status(uid),
      goalResults: goals.results(uid, pairId),
      routines: habitStore.routineRows(uid, pairId),
      dates: dates.list(pairId),
      meals: query(
        "SELECT id,creator_id AS creatorId,title,date,notes,starts_at AS startsAt FROM meals WHERE pair_id=? ORDER BY date DESC LIMIT 100",
        pairId,
      ).map((m) => ({
        ...m,
        state:
          one(
            "SELECT state FROM meal_state WHERE meal_id=? AND user_id=?",
            m.id,
            uid,
          )?.state ?? "undecided",
        revision:
          one(
            "SELECT revision FROM meal_state WHERE meal_id=? AND user_id=?",
            m.id,
            uid,
          )?.revision ?? 0,
        partnerState:
          one(
            "SELECT state FROM meal_state WHERE meal_id=? AND user_id<>?",
            m.id,
            uid,
          )?.state ?? "undecided",
      })),
      checkins: query(
        "SELECT id,user_id AS ownerId,mood,date,created_at AS createdAt FROM checkins WHERE pair_id=? ORDER BY date DESC LIMIT 100",
        pairId,
      ),
      encouragements: query(
        `SELECT id,user_id AS ownerId,text,date,edited_at AS editedAt,photo_id AS photoId,${moreOfMessage} FROM encouragements LEFT JOIN message_photos ON message_id=id WHERE pair_id=? ORDER BY date DESC LIMIT 100`,
        pairId,
      ).map(withPhotoIds),
      reactions: pairId ? reactions.list(pairId) : [],
    };
  }
  const energy = (value) =>
    value === undefined || value === null ? null : number(value, 1, 20000);
  const note = (value) =>
    value === undefined || value === null || value === ""
      ? null
      : text(value, 280);
  // A distance entered by hand uses the duration of the activity and has no route.
  const setDistance = (workoutId, minutes, meters) => {
    run("DELETE FROM workout_tracks WHERE workout_id=?", workoutId);
    if (meters !== null)
      run(
        "INSERT INTO workout_tracks(workout_id,seconds,meters) VALUES(?,?,?)",
        workoutId,
        minutes * 60,
        number(meters, 1, 1000000),
      );
  };
  // Correcting or repeating a value updates the entry of that day.
  const setWeight = (uid, grams, date) => {
    const existing = one(
      "SELECT id FROM weights WHERE user_id=? AND date=? ORDER BY id LIMIT 1",
      uid,
      date,
    );
    if (existing)
      run("UPDATE weights SET grams=? WHERE id=?", grams, existing.id);
    else createOnce("weights", undefined, { user_id: uid, grams, date });
  };
  // The civil date of the person, which can differ from the server's.
  const today = (b) =>
    b.date === undefined ? now().slice(0, 10) : activityDay(b.date);
  function mutate(uid, actor, pairHeader, path, verb, b) {
    const { result, news } = change(uid, actor, pairHeader, path, verb, b);
    // The write-ahead log can still contain the deleted rows.
    if (path === "/api/account/delete")
      db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    // Only confirmed changes are announced.
    if (news) onNews?.(news);
    return result;
  }
  // What the partner hears about a change, if there is a partner.
  function newsFor(uid, category, tab, text) {
    const to = one(
      "SELECT user_id FROM members WHERE pair_id=? AND user_id<>?",
      getPair(uid),
      uid,
    )?.user_id;
    const { name } = one("SELECT name FROM users WHERE id=?", uid);
    return to ? { to, category, tab, text: `${name} ${text}` } : null;
  }
  // Adds a workout from another app with nothing but an import token. It stays private.
  function importWorkout(token, body) {
    const { result, news } = transaction(() => {
      const uid = imports.authenticate(token);
      const workout = imports.parse(body);
      const { kind, minutes, date, kcal, meters, note } = workout;
      const added = imports.add(uid, workout, () => {
        const workoutId = id();
        run(
          "INSERT INTO workouts(id,user_id,kind,minutes,date,note,created_at) VALUES(?,?,?,?,?,?,?)",
          workoutId,
          uid,
          kind,
          minutes,
          date,
          note,
          now(),
        );
        if (kcal !== null) goals.setEnergy(workoutId, kcal);
        setDistance(workoutId, minutes, meters);
        return workoutId;
      });
      return {
        result: { added, kind, minutes, date },
        news:
          added && goals.sync(uid, date)
            ? newsFor(uid, "posts", "today", "reached the weekly goal.")
            : null,
      };
    });
    if (news) onNews?.(news);
    return result;
  }
  function change(uid, actor, pairHeader, path, verb, b) {
    return transaction(() => {
      const pairId = ensureContext(uid, actor, pairHeader);
      let result = { ok: true };
      let news = null;
      // One change causes one notification at most.
      const tell = (...message) => {
        news = newsFor(uid, ...message) ?? news;
      };
      const tellGoal = (reached) => {
        if (reached) tell("posts", "today", "reached the weekly goal.");
      };
      const askTogether = (workoutId) => {
        const state = together.ask(uid, requirePair(pairId), workoutId);
        if (state === "asked")
          tell("posts", "today", "asks if you did an activity together.");
        if (state === "joined")
          tell("posts", "today", "confirmed your activity together.");
      };
      if (path === "/api/push/preferences" && verb === "POST") {
        push.setPreferences(uid, b);
      } else if (path === "/api/import-token" && verb === "POST") {
        result = { token: imports.create(uid) };
      } else if (path === "/api/import-token" && verb === "DELETE") {
        imports.revoke(uid);
      } else if (path === "/api/profile" && verb === "POST") {
        run("UPDATE users SET name=? WHERE id=?", text(b.name, 80), uid);
      } else if (path === profilePhotoPath && verb === "POST") {
        validate(Object.hasOwn(b, "photo"));
        photos.setForProfile(uid, parsePhoto(b.photo));
      } else if (path === "/api/profile/time-zone" && verb === "POST") {
        validate(Object.hasOwn(b, "timeZone") && typeof b.shared === "boolean");
        const zone = b.timeZone === null ? null : timeZone(b.timeZone);
        validate(!b.shared || zone !== null, "Select a time zone to share.");
        run(
          `INSERT INTO profile_preferences(user_id,time_zone,time_zone_pair_id) VALUES(?,?,?)
           ON CONFLICT(user_id) DO UPDATE SET time_zone=excluded.time_zone,time_zone_pair_id=excluded.time_zone_pair_id`,
          uid,
          zone,
          b.shared ? requirePair(pairId) : null,
        );
      } else if (path === "/api/profile/setup" && verb === "POST") {
        validate(typeof b.completed === "boolean");
        run(
          `INSERT INTO profile_preferences(user_id,setup_complete) VALUES(?,?)
           ON CONFLICT(user_id) DO UPDATE SET setup_complete=excluded.setup_complete`,
          uid,
          b.completed ? 1 : 0,
        );
      } else if (path === "/api/account/delete" && verb === "POST") {
        validate(typeof b.password === "string" && b.password.length <= 128);
        const account = one("SELECT salt,hash FROM users WHERE id=?", uid);
        if (
          !account ||
          !matching(hashPassword(b.password, account.salt), account.hash)
        )
          fail(403, "Incorrect password");
        if (pairId) run("DELETE FROM pairs WHERE id=?", pairId);
        run("DELETE FROM users WHERE id=?", uid);
      } else if (path === "/api/pair/invite" && verb === "POST") {
        if (pairId) fail(409, "Already paired");
        const code = randomBytes(8).toString("hex").toUpperCase(),
          expiresAt = new Date(Date.now() + 24 * 3600000).toISOString();
        run("DELETE FROM invites WHERE user_id=? OR expires_at<=?", uid, now());
        run("INSERT INTO invites VALUES (?,?,?)", sha(code), uid, expiresAt);
        result = { code, expiresAt, invite: { code, expiresAt } };
      } else if (path === "/api/pair/join" && verb === "POST") {
        if (pairId) fail(409, "Already paired");
        const code = text(b.code, 64).replace(/\s|-/g, "").toUpperCase();
        const invite = one(
          "SELECT user_id FROM invites WHERE digest=? AND expires_at>?",
          sha(code),
          now(),
        );
        if (!invite || invite.user_id === uid || getPair(invite.user_id))
          fail(409, "Invitation is invalid or expired");
        const pid = id();
        run("INSERT INTO pairs(id,goal_enabled) VALUES(?,0)", pid);
        run(
          "INSERT INTO members VALUES(?,?),(?,?)",
          uid,
          pid,
          invite.user_id,
          pid,
        );
        run("DELETE FROM invites WHERE user_id IN (?,?)", uid, invite.user_id);
      } else if (path === "/api/pair/disconnect" && verb === "POST") {
        run("DELETE FROM pairs WHERE id=?", requirePair(pairId));
      } else if (path === "/api/pair/goal" && verb === "POST") {
        const reunion =
          b.reunionDate == null || b.reunionDate === ""
            ? null
            : day(b.reunionDate);
        run(
          "UPDATE pairs SET reunion_date=?,goal_updated_at=? WHERE id=?",
          reunion,
          now(),
          requirePair(pairId),
        );
        if (Object.hasOwn(b, "goalDays"))
          habitStore.setDayGoal(
            pairId,
            b.goalDays == null ? null : number(b.goalDays, 1, 7),
          );
      } else if (path === "/api/personal-goal" && verb === "POST") {
        validate(!Object.hasOwn(b, "shared") || typeof b.shared === "boolean");
        if (Object.hasOwn(b, "expected")) {
          validate(
            b.expected &&
              (b.expected.minutes === null ||
                typeof b.expected.minutes === "number") &&
              typeof b.expected.shared === "boolean",
          );
          const current = habitStore.personalGoals(uid);
          if (
            current.personalGoalMinutes !== b.expected.minutes ||
            current.personalGoalShared !== b.expected.shared
          )
            fail(
              409,
              "Your personal goal was changed elsewhere. Check the latest value and try again.",
            );
        }
        validate(
          !Object.hasOwn(b, "resultShared") ||
            typeof b.resultShared === "boolean",
        );
        const minutes = b.minutes == null ? null : number(b.minutes, 1, 10080);
        habitStore.setPersonalGoal(
          uid,
          minutes,
          minutes != null && b.shared === true ? requirePair(pairId) : null,
        );
        // Without the field, the existing choice stays as it is.
        if (minutes === null || b.resultShared === false)
          goals.share(uid, null);
        else if (b.resultShared) goals.share(uid, requirePair(pairId));
        tellGoal(goals.sync(uid, today(b), { goalChanged: true }));
      } else if (path === "/api/weight-goal" && verb === "POST") {
        validate(Object.hasOwn(b, "kg"));
        const grams =
          b.kg === null
            ? null
            : Math.round(number(b.kg, 20, 500, false) * 1000);
        habitStore.setWeightGoal(uid, grams);
      } else if (path === "/api/setup/weight" && verb === "POST") {
        validate(Object.hasOwn(b, "kg") && Object.hasOwn(b, "goalKg"));
        const grams = (value) =>
          value === null
            ? null
            : Math.round(number(value, 20, 500, false) * 1000);
        const current = grams(b.kg);
        const goal = grams(b.goalKg);
        if (current !== null) setWeight(uid, current, activityDay(b.date));
        habitStore.setWeightGoal(uid, goal);
      } else if (path === "/api/routines/revoke" && verb === "POST") {
        validate(Object.hasOwn(b, "id"));
        habitStore.revokeRoutineSharing(
          uid,
          requirePair(pairId),
          b.id === null ? null : text(b.id, 80),
        );
      } else if (path === "/api/routines" && verb === "POST") {
        validate(
          routineKinds.includes(b.kind) &&
            typeof b.checked === "boolean" &&
            typeof b.shared === "boolean",
        );
        validate(!b.shared || b.checked);
        habitStore.setRoutine({
          id: id(),
          uid,
          pairId: b.shared ? requirePair(pairId) : null,
          kind: b.kind,
          date: activityDay(b.date),
          checked: b.checked,
          shared: b.shared,
        });
      } else if (path === "/api/workouts" && verb === "POST") {
        validate(typeof b.shared === "boolean");
        validate(
          b.together === undefined ||
            b.together === false ||
            (b.together === true && b.shared),
        );
        const track = parseTrack(b.track);
        const kcal = energy(b.kcal);
        const trained = parseTraining(b.training);
        const workoutId = createOnce(
          "workouts",
          b.id,
          {
            user_id: uid,
            pair_id: b.shared ? requirePair(pairId) : null,
            kind: text(b.kind, 80),
            minutes: number(b.minutes, 1, 1440),
            date: activityDay(b.date),
            note: note(b.note),
          },
          {
            created_at: now(),
            started_at:
              b.recordedAt === undefined ? null : pastInstant(b.recordedAt),
          },
        );
        if (workoutId && b.startedAt !== undefined)
          imports.remember(uid, b.startedAt, workoutId);
        // An activity logged for a planned date completes it for this person.
        // A recording is never lost because its date was cancelled in the meantime.
        if (workoutId && pairId && b.dateId !== undefined)
          dates.completeIfOpen(uid, pairId, b.dateId);
        if (workoutId && kcal !== null) goals.setEnergy(workoutId, kcal);
        if (workoutId && trained) training.save(uid, workoutId, trained);
        if (workoutId && track)
          run(
            "INSERT INTO workout_tracks(workout_id,seconds,meters,route) VALUES(?,?,?,?)",
            workoutId,
            track.seconds,
            track.meters,
            track.route,
          );
        else if (workoutId && b.meters !== undefined)
          setDistance(workoutId, b.minutes, b.meters);
        if (workoutId && b.shared)
          tell("posts", "today", "shared an activity.");
        tellGoal(goals.sync(uid, b.date));
        if (workoutId && b.together) askTogether(workoutId);
      } else if (workoutPhotoPath.test(path)) {
        const [, workoutId, photoId] = workoutPhotoPath.exec(path);
        if (verb === "DELETE" && photoId)
          photos.removeFromWorkout(uid, workoutId, photoId);
        else if (verb === "POST" && !photoId) {
          const photo = parsePhoto(b.photo);
          validate(photo, "This photo cannot be used.");
          if (
            photos.addToWorkout(uid, workoutId, photo) &&
            together.other(workoutId)
          )
            tell("posts", "today", "added a photo to your activity together.");
        } else fail(404, "Action not found");
      } else if (togetherPath.test(path) && verb === "POST") {
        // About an own activity: asks the partner, or separates the two entries again.
        const workoutId = togetherPath.exec(path)[1];
        validate(typeof b.together === "boolean");
        if (b.together) askTogether(workoutId);
        else {
          if (
            !one(
              "SELECT id FROM workouts WHERE id=? AND user_id=?",
              workoutId,
              uid,
            )
          )
            fail(404, "Entry not found");
          together.end(workoutId, { dismiss: true });
        }
      } else if (path.startsWith("/api/together/") && verb === "POST") {
        // About an activity of the partner: confirms it, or says no.
        const days = together.answer(
          uid,
          requirePair(pairId),
          path.split("/").at(-1),
          b,
        );
        const reached = (days ?? []).map((date) => goals.sync(uid, date));
        tellGoal(reached.some(Boolean));
        if (days) tell("posts", "today", "confirmed your activity together.");
      } else if (path.startsWith("/api/workouts/") && verb === "POST") {
        const workoutId = path.split("/").at(-1);
        const current = one(
          "SELECT kind,minutes,date,pair_id IS NOT NULL AS shared,kcal,note,route IS NOT NULL AS hasRoute FROM workouts LEFT JOIN workout_energy ON workout_energy.workout_id=id LEFT JOIN workout_tracks ON workout_tracks.workout_id=id WHERE id=? AND user_id=?",
          workoutId,
          uid,
        );
        if (!current) fail(404, "Entry not found");
        if (Object.hasOwn(b, "shared")) {
          validate(typeof b.shared === "boolean");
          run(
            "UPDATE workouts SET pair_id=? WHERE id=? AND user_id=?",
            b.shared ? requirePair(pairId) : null,
            workoutId,
            uid,
          );
          if (!b.shared) {
            together.end(workoutId);
            reactions.forget("workout", workoutId);
          } else if (!current.shared)
            tell("posts", "today", "shared an activity.");
        } else {
          validate(
            b.expected &&
              typeof b.expected.kind === "string" &&
              typeof b.expected.minutes === "number" &&
              typeof b.expected.date === "string" &&
              typeof b.expected.shared === "boolean",
          );
          if (
            current.kind !== b.expected.kind ||
            current.minutes !== b.expected.minutes ||
            current.date !== b.expected.date ||
            Boolean(current.shared) !== b.expected.shared ||
            (Object.hasOwn(b.expected, "kcal") &&
              current.kcal !== b.expected.kcal) ||
            (Object.hasOwn(b.expected, "note") &&
              current.note !== b.expected.note)
          )
            fail(
              409,
              "This activity was changed elsewhere. Check the latest details and try again.",
            );
          const common = [
            text(b.kind, 80),
            activityDay(b.date),
            Object.hasOwn(b, "note") ? note(b.note) : current.note,
          ];
          run(
            "UPDATE workouts SET kind=?,date=?,note=?,minutes=? WHERE id=? AND user_id=?",
            ...common,
            number(b.minutes, 1, 1440),
            workoutId,
            uid,
          );
          if (Object.hasOwn(b, "kcal"))
            goals.setEnergy(workoutId, energy(b.kcal));
          if (Object.hasOwn(b, "meters") && !current.hasRoute)
            setDistance(workoutId, b.minutes, b.meters);
          // What both did together stays the same in both entries.
          const partner = together.other(workoutId);
          if (partner) {
            run(
              "UPDATE workouts SET kind=?,date=?,note=? WHERE id=?",
              ...common,
              partner.id,
            );
            goals.sync(partner.ownerId, current.date);
            goals.sync(partner.ownerId, b.date);
          }
          goals.sync(uid, current.date);
          tellGoal(goals.sync(uid, b.date));
        }
      } else if (path.startsWith("/api/workouts/") && verb === "DELETE") {
        const workoutId = path.split("/").at(-1);
        photos.removeFromWorkout(uid, workoutId);
        // The partner keeps the own entry with its photos.
        together.end(workoutId, { removed: true });
        const removed = one(
          "DELETE FROM workouts WHERE id=? AND user_id=? RETURNING date",
          workoutId,
          uid,
        );
        reactions.forget("workout", workoutId);
        goals.sync(uid, removed.date);
      } else if (path === "/api/weights" && verb === "POST") {
        createOnce("weights", b.id, {
          user_id: uid,
          grams: Math.round(number(b.kg, 20, 500, false) * 1000),
          date: activityDay(b.date),
        });
      } else if (path.startsWith("/api/weights/") && verb === "DELETE") {
        if (
          !run(
            "DELETE FROM weights WHERE id=? AND user_id=?",
            path.split("/").at(-1),
            uid,
          ).changes
        )
          fail(404, "Entry not found");
      } else if (path === "/api/foods" && verb === "POST") {
        foods.save(uid, b);
      } else if (path.startsWith("/api/foods/") && verb === "DELETE") {
        foods.remove(uid, path.split("/").at(-1));
      } else if (path === "/api/meal-posts" && verb === "POST") {
        validate(typeof b.shared === "boolean");
        if (
          mealPosts.add(uid, b.shared ? requirePair(pairId) : null, b) &&
          b.shared
        )
          tell("posts", "today", "shared a meal.");
      } else if (path === "/api/diary" && verb === "POST") {
        mealPosts.log(uid, b);
      } else if (
        path.startsWith("/api/diary/") &&
        ["POST", "DELETE"].includes(verb)
      ) {
        const [postId, itemId] = path.split("/").slice(3);
        const grams = verb === "DELETE" ? null : (b.grams ?? NaN);
        if (mealPosts.changeItem(uid, postId, itemId, grams))
          reactions.forget("meal", postId);
      } else if (path === "/api/nutrition-goal" && verb === "POST") {
        mealPosts.setGoal(uid, b);
      } else if (path === "/api/calorie-plan" && verb === "POST") {
        const date = activityDay(b.date);
        const goalKg = habitStore.personalGoals(uid).weightGoalKg ?? null;
        mealPosts.setEnergyGoal(
          uid,
          caloriePlans.set(uid, b, { goalKg, date }),
        );
        const grams = Math.round(b.kg * 1000);
        // An unchanged weight is not a new measurement.
        if (weightRows(uid)[0]?.kg !== grams / 1000)
          setWeight(uid, grams, date);
      } else if (path === "/api/calorie-plan/keep" && verb === "POST") {
        caloriePlans.keep(uid, activityDay(b.date));
      } else if (path === "/api/calorie-plan/check" && verb === "POST") {
        const date = activityDay(b.date);
        validate(["adjust", "log", "keep"].includes(b.choice));
        const plan = caloriePlans.get(uid);
        if (!plan) fail(404, "There is no calculated calorie limit.");
        if (b.choice === "adjust") {
          const own = habitStore.personalGoals(uid);
          if (
            b.expected?.limit !== plan.limit ||
            b.expected.limit !== mealPosts.goal(uid).energy ||
            b.expected.minutes !== own.personalGoalMinutes
          )
            fail(
              409,
              "Your goals were changed elsewhere. Check the latest values and try again.",
            );
          number(b.limit, 1, 20000);
          if (b.limit !== plan.limit) {
            const kg = weightRows(uid)[0]?.kg;
            validate(kg);
            const goalKg = own.weightGoalKg;
            caloriePlans.correct(uid, b.limit, { kg, goalKg, date });
            mealPosts.setEnergyGoal(uid, b.limit);
          }
          if (b.minutes !== own.personalGoalMinutes) {
            habitStore.setPersonalGoal(
              uid,
              number(b.minutes, 1, 10080),
              own.personalGoalShared ? requirePair(pairId) : null,
            );
            tellGoal(goals.sync(uid, date, { goalChanged: true }));
          }
        }
        caloriePlans.answered(uid, b.choice, date);
      } else if (path === "/api/saved-meals" && verb === "POST") {
        savedMeals.add(uid, b);
      } else if (path.startsWith("/api/saved-meals/") && verb === "POST") {
        savedMeals.edit(uid, path.split("/").at(-1), b);
      } else if (path.startsWith("/api/saved-meals/") && verb === "DELETE") {
        savedMeals.remove(uid, path.split("/").at(-1));
      } else if (path === "/api/meal-plan" && verb === "POST") {
        mealPlans.add(uid, b);
      } else if (path === "/api/meal-plan/eaten" && verb === "POST") {
        mealPlans.eat(uid, b);
      } else if (path.startsWith("/api/meal-plan/") && verb === "POST") {
        mealPlans.edit(uid, path.split("/").at(-1), b);
      } else if (path.startsWith("/api/meal-plan/") && verb === "DELETE") {
        mealPlans.remove(uid, path.split("/").at(-1));
      } else if (path === "/api/cheat-day" && verb === "POST") {
        cheatDays.set(uid, b);
      } else if (path === "/api/training-plan" && verb === "POST") {
        training.set(uid, b);
      } else if (path === "/api/training-plan" && verb === "DELETE") {
        training.remove(uid);
      } else if (path === "/api/training-exclusions" && verb === "POST") {
        training.setExcluded(uid, b);
      } else if (path === "/api/recipe-tastes" && verb === "POST") {
        recipes.rate(uid, b.id, b.liked);
      } else if (path === "/api/food-preferences" && verb === "POST") {
        recipes.setPreferences(uid, b);
      } else if (
        path.startsWith("/api/meal-posts/") &&
        verb === "POST" &&
        Object.hasOwn(b, "title")
      ) {
        mealPosts.edit(uid, path.split("/").at(-1), b);
      } else if (path.startsWith("/api/meal-posts/") && verb === "POST") {
        validate(typeof b.shared === "boolean");
        const changed = mealPosts.share(
          uid,
          path.split("/").at(-1),
          b.shared ? requirePair(pairId) : null,
        );
        if (b.shared && changed) tell("posts", "today", "shared a meal.");
        if (!b.shared) reactions.forget("meal", path.split("/").at(-1));
      } else if (path.startsWith("/api/meal-posts/") && verb === "DELETE") {
        mealPosts.remove(uid, path.split("/").at(-1));
        reactions.forget("meal", path.split("/").at(-1));
      } else if (path === "/api/reactions" && verb === "POST") {
        const added = reactions.add(uid, requirePair(pairId), b);
        if (added)
          tell(
            "messages",
            "today",
            b.kind === "reply" ? "replied to you." : "reacted to your post.",
          );
      } else if (path.startsWith("/api/reactions/") && verb === "DELETE") {
        reactions.remove(uid, path.split("/").at(-1));
      } else if (path === "/api/checkins" && verb === "POST") {
        run(
          "INSERT INTO checkins(id,pair_id,user_id,mood,date,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(pair_id,user_id,date) DO UPDATE SET mood=excluded.mood,created_at=excluded.created_at",
          id(),
          requirePair(pairId),
          uid,
          text(b.mood, 80),
          day(b.date),
          now(),
        );
        tell("messages", "today", "shared a check-in.");
      } else if (path.startsWith("/api/checkins/") && verb === "DELETE") {
        const checkinId = path.split("/").at(-1);
        if (
          !run("DELETE FROM checkins WHERE id=? AND user_id=?", checkinId, uid)
            .changes
        )
          fail(404, "Mood not found");
        reactions.forget("checkin", checkinId);
      } else if (path === "/api/encouragements" && verb === "POST") {
        const timestamp = Date.now();
        const sentPhotos = parsePhotos(b);
        const count = sentPhotos.length;
        const row = {
          pair_id: requirePair(pairId),
          user_id: uid,
          // A photo can be sent without words.
          text: count && !b.text ? "" : text(b.text, 280),
        };
        const sent = createOnce("encouragements", b.id, row, () => {
          const recent = one(
            "SELECT COUNT(*) AS count,MAX(CASE WHEN text=? THEN date END) AS latest FROM encouragements WHERE pair_id=? AND user_id=? AND date>=?",
            row.text,
            row.pair_id,
            uid,
            new Date(timestamp - 864e5).toISOString(),
          );
          if (recent.count >= 10)
            fail(
              429,
              "You have sent several encouragements today. Please try again later.",
            );
          if (
            !count &&
            recent.latest &&
            Date.parse(recent.latest) > timestamp - 30000
          )
            fail(
              429,
              "Please wait a moment before sending the same message again.",
            );
          return { date: new Date(timestamp).toISOString() };
        });
        if (sent && count) {
          photos.addToMessage(uid, sent, sentPhotos);
          tell(
            "posts",
            "today",
            count > 1 ? `shared ${count} photos.` : "shared a photo.",
          );
        } else if (sent)
          tell(
            "messages",
            "today",
            {
              [highFiveText]: "sent you a High Five 🙌",
              [nudgeText]: "is thinking of you 👋",
            }[row.text] ?? "sent you a message.",
          );
      } else if (path.startsWith("/api/encouragements/") && verb === "POST") {
        const messageId = path.split("/").at(-1);
        const current = one(
          "SELECT text,photo_id AS photoId FROM encouragements LEFT JOIN message_photos ON message_id=id WHERE id=? AND user_id=?",
          messageId,
          uid,
        );
        if (!current) fail(404, "Message not found");
        const edited = current.photoId && !b.text ? "" : text(b.text, 280);
        // The partner may have answered the first version, so a change is marked.
        if (edited !== current.text)
          run(
            "UPDATE encouragements SET text=?,edited_at=? WHERE id=?",
            edited,
            now(),
            messageId,
          );
      } else if (path.startsWith("/api/encouragements/") && verb === "DELETE") {
        const messageId = path.split("/").at(-1);
        if (
          !run(
            "DELETE FROM encouragements WHERE id=? AND user_id=?",
            messageId,
            uid,
          ).changes
        )
          fail(404, "Message not found");
        reactions.forget("message", messageId);
      } else if (path === "/api/dates" && verb === "POST") {
        if (dates.propose(uid, requirePair(pairId), b))
          tell("plans", "plan", "suggested a workout date.");
      } else if (path.startsWith("/api/dates/") && verb === "POST") {
        dates.act(uid, requirePair(pairId), path.split("/").at(-1), b);
        const text = {
          accept: "accepted your workout date.",
          decline: "cannot make the workout date.",
          reschedule: "suggested a new time for your workout date.",
          cancel: "cancelled a workout date.",
        }[b.action];
        if (text) tell("plans", "plan", text);
      } else if (path === "/api/meals" && verb === "POST") {
        const startsAt = b.startsAt == null ? null : instant(b.startsAt);
        const mid = createOnce("meals", b.id, {
          pair_id: requirePair(pairId),
          creator_id: uid,
          title: text(b.title, 100),
          date: planDay(b.date),
          notes: b.notes == null || b.notes === "" ? "" : text(b.notes, 1000),
          starts_at: startsAt,
        });
        if (mid)
          run(
            "INSERT INTO meal_state(meal_id,user_id,state) VALUES(?,?,?)",
            mid,
            uid,
            "planned",
          );
        if (mid) tell("plans", "plan", "suggested a cooking date.");
      } else if (path.startsWith("/api/meals/") && verb === "DELETE") {
        const mid = path.split("/").at(-1);
        if (
          !run(
            "DELETE FROM meals WHERE id=? AND pair_id=? AND creator_id=?",
            mid,
            requirePair(pairId),
            uid,
          ).changes
        )
          fail(404, "Cooking date not found");
      } else if (path.startsWith("/api/meals/") && verb === "POST") {
        const mid = path.split("/").at(-1);
        if (
          !one(
            "SELECT id FROM meals WHERE id=? AND pair_id=?",
            mid,
            requirePair(pairId),
          )
        )
          fail(404, "Cooking date not found");
        validate(
          ["planned", "cooked", "skipped", "undecided"].includes(b.state),
        );
        const current = one(
          "SELECT state,revision FROM meal_state WHERE meal_id=? AND user_id=?",
          mid,
          uid,
        );
        if (b.expectedRevision !== (current?.revision ?? 0))
          fail(
            409,
            "Your participation was changed elsewhere. Check the latest status and try again.",
          );
        run(
          "INSERT INTO meal_state(meal_id,user_id,state,revision) VALUES(?,?,?,1) ON CONFLICT(meal_id,user_id) DO UPDATE SET state=excluded.state,revision=meal_state.revision+1",
          mid,
          uid,
          b.state,
        );
        if (b.state === "planned" && current?.state !== "planned")
          tell("plans", "plan", "is in for your cooking date.");
      } else fail(404, "Action not found");
      return { result, news };
    });
  }
  // Routes can reveal where someone lives, so only the owner can read them.
  function workoutRoute(uid, workoutId) {
    const row = one(
      "SELECT route FROM workout_tracks JOIN workouts ON id=workout_id WHERE id=? AND user_id=? AND route IS NOT NULL",
      workoutId,
      uid,
    );
    if (!row) fail(404, "Entry not found");
    return { route: JSON.parse(row.route) };
  }
  function exportOwn(uid) {
    const photoIds = photos.ofWorkouts(uid, null);
    const links = together.states(getPair(uid));
    return {
      me: user(uid),
      ...habitStore.ownExport(uid),
      ...goals.own(uid),
      goalResults: goals.exportResults(uid),
      mealPosts: mealPosts.all(uid),
      nutritionGoal: mealPosts.goal(uid),
      caloriePlan: caloriePlans.get(uid),
      cheatDays: cheatDays.list(uid),
      savedMeals: savedMeals.list(uid),
      mealPlan: mealPlans.all(uid),
      training: training.all(uid),
      recipeTastes: recipes.tastes(uid),
      foodPreferences: recipes.preferences(uid),
      workoutImport: imports.status(uid),
      signIns: signIns.own(uid),
      workouts: query(
        "SELECT id,kind,minutes,date,pair_id IS NOT NULL AS shared,seconds,meters,route,kcal,note FROM workouts LEFT JOIN workout_tracks ON workout_tracks.workout_id=id LEFT JOIN workout_energy ON workout_energy.workout_id=id WHERE user_id=?",
        uid,
      ).map(({ seconds, meters, route, ...w }) => ({
        ...w,
        shared: Boolean(w.shared),
        together: links.get(w.id)?.state === "joined",
        photoIds: photoIds.get(w.id) ?? [],
        ...(seconds === null
          ? {}
          : { seconds, meters, route: JSON.parse(route ?? "[]") }),
      })),
      weights: query(
        "SELECT id,grams/1000.0 AS kg,date FROM weights WHERE user_id=?",
        uid,
      ),
      foods: foods.list(uid),
      checkins: query("SELECT mood,date FROM checkins WHERE user_id=?", uid),
      encouragements: query(
        `SELECT text,date,photo_id AS photoId,${moreOfMessage} FROM encouragements LEFT JOIN message_photos ON message_id=id WHERE user_id=?`,
        uid,
      ).map(withPhotoIds),
      dates: query(
        "SELECT title,date,minutes,status FROM dates WHERE creator_id=?",
        uid,
      ),
      meals: query(
        "SELECT title,date,notes,starts_at AS startsAt FROM meals WHERE creator_id=?",
        uid,
      ),
      reactions: reactions.exportOwn(uid),
      mealParticipation: query(
        "SELECT m.date,s.state FROM meal_state s JOIN meals m ON m.id=s.meal_id WHERE s.user_id=?",
        uid,
      ),
      dateParticipation: query(
        "SELECT d.date,p.completed FROM participation p JOIN dates d ON d.id=p.date_id WHERE p.user_id=?",
        uid,
      ).map((x) => ({ ...x, completed: Boolean(x.completed) })),
    };
  }
  return {
    register,
    login,
    verifyEmail,
    requestRecovery,
    resetPassword,
    authenticate,
    renewSession,
    logout,
    dashboard,
    mutate,
    exportOwn,
    workoutRoute,
    push,
    signIns: {
      touch: (...args) => transaction(() => signIns.touch(...args)),
      end: (...args) => transaction(() => signIns.end(...args)),
      list: signIns.list,
    },
    importWorkout,
    checkImport: imports.authenticate,
    photo: (uid, photoId) => photos.read(uid, getPair(uid), photoId),
    ensureContext,
    close: () => db.close(),
  };
}
