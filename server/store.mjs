import { DatabaseSync } from "node:sqlite";
import { journeyStore, migrateJourney } from "./journey.mjs";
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
} from "./validation.mjs";
import { sha, hashPassword, matching, now, id } from "./primitives.mjs";
import { accounts } from "./accounts.mjs";
import { migrateBase } from "./schema.mjs";
import { migrateTracks, parseTrack } from "./tracks.mjs";
import { foodStore, migrateFoods } from "./foods.mjs";
import { goalStore, migrateGoals } from "./goals.mjs";
import { mealPostStore, migrateMealPosts } from "./meal-posts.mjs";
import {
  migratePhotos,
  parsePhoto,
  photoStore,
  workoutPhotoPath,
} from "./photos.mjs";
export { HttpError } from "./validation.mjs";

export function openStore(
  filename,
  { registrationCode, production = false, photoStorage } = {},
) {
  const db = new DatabaseSync(filename);
  migrateBase(db);
  const query = (sql, ...args) => db.prepare(sql).all(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  migrateHabits(db);
  migrateJourney(db);
  migrateTracks(db);
  migrateFoods(db);
  migrateGoals(db);
  migratePhotos(db);
  migrateMealPosts(db);
  const journey = journeyStore({ one, run });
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
  const photos = photoStore({ one, run, limit: photoStorage });
  const mealPosts = mealPostStore({ query, one, run, createOnce, photos });
  const user = (value) => {
    const row = one(
      `SELECT u.id,u.name,u.email,u.email_verified_at AS emailVerifiedAt,
       p.time_zone AS timeZone,COALESCE(p.setup_complete,1) AS setupComplete,
       p.time_zone_pair_id IS NOT NULL AS timeZoneShared
       FROM users u LEFT JOIN profile_preferences p ON p.user_id=u.id WHERE u.id=?`,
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
    logout,
  } = accounts({
    one,
    run,
    transaction,
    registrationCode,
    production,
  });
  // An invite's plaintext is returned at creation only; no recoverable secret is stored.
  const workoutRows = (uid, pairId) => {
    const fields =
      "id,user_id AS ownerId,kind,minutes,date,pair_id IS NOT NULL AS shared,seconds,meters,created_at AS createdAt,photo_id AS photoId";
    const source =
      "workouts LEFT JOIN workout_tracks ON workout_tracks.workout_id=id LEFT JOIN workout_photos ON workout_photos.workout_id=id";
    const ownRows = goals.withEnergy(
      uid,
      query(
        `SELECT ${fields},route IS NOT NULL AS hasRoute,kcal FROM ${source} LEFT JOIN workout_energy ON workout_energy.workout_id=id WHERE user_id=? ORDER BY date DESC,id LIMIT 500`,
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
      .map((w) => ({ ...w, shared: Boolean(w.shared) }));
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
  const getDates = (pairId) =>
    query(
      "SELECT id,creator_id AS creatorId,title,date,minutes,status,schedule_revision AS scheduleRevision FROM dates WHERE pair_id=? ORDER BY CASE WHEN status IN ('proposed','accepted') AND date>=? THEN 0 ELSE 1 END, CASE WHEN status IN ('proposed','accepted') AND date>=? THEN date END ASC, date DESC LIMIT 100",
      pairId,
      now(),
      now(),
    ).map((d) => ({
      ...d,
      completedBy: query(
        "SELECT user_id FROM participation WHERE date_id=? AND completed=1",
        d.id,
      ).map((x) => x.user_id),
      readyBy: query(
        "SELECT user_id FROM participation WHERE date_id=? AND ready_until>? AND completed=0",
        d.id,
        now(),
      ).map((x) => x.user_id),
    }));
  function dashboard(uid) {
    const pairId = getPair(uid);
    const partner = pairId
      ? one(
          `SELECT u.id,u.name,CASE WHEN p.time_zone_pair_id=m.pair_id THEN p.time_zone END AS timeZone
           FROM users u JOIN members m ON m.user_id=u.id
           LEFT JOIN profile_preferences p ON p.user_id=u.id WHERE m.pair_id=? AND u.id<>?`,
          pairId,
          uid,
        )
      : null;
    const pair = pairId
      ? {
          ...one(
            "SELECT id,CASE WHEN goal_enabled=1 THEN goal_minutes END AS goalMinutes,reunion_date AS reunionDate,goal_updated_at AS goalUpdatedAt FROM pairs WHERE id=?",
            pairId,
          ),
          journey: journey.get(pairId),
          goalDays: habitStore.dayGoal(pairId),
          connectedDays: habitStore.connectedDays(pairId),
          partner: {
            ...partner,
            sharedGoalMinutes: habitStore.sharedPersonalGoal(
              partner.id,
              pairId,
            ),
            reportedGoals: goals.reported(partner.id, pairId),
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
      weights: weightRows(uid),
      foods: foods.list(uid),
      mealPosts: mealPosts.list(uid, pairId),
      goalResults: goals.results(uid, pairId),
      routines: habitStore.routineRows(uid, pairId),
      dates: getDates(pairId),
      meals: query(
        "SELECT id,creator_id AS creatorId,title,date,notes FROM meals WHERE pair_id=? ORDER BY date DESC LIMIT 100",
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
        "SELECT id,user_id AS ownerId,mood,date FROM checkins WHERE pair_id=? ORDER BY date DESC LIMIT 100",
        pairId,
      ),
      encouragements: query(
        "SELECT id,user_id AS ownerId,text,date FROM encouragements WHERE pair_id=? ORDER BY date DESC LIMIT 100",
        pairId,
      ),
    };
  }
  const energy = (value) =>
    value === undefined || value === null ? null : number(value, 1, 20000);
  // The civil date of the person, which can differ from the server's.
  const today = (b) =>
    b.date === undefined ? now().slice(0, 10) : activityDay(b.date);
  function mutate(uid, actor, pairHeader, path, verb, b) {
    const result = change(uid, actor, pairHeader, path, verb, b);
    // The write-ahead log can still contain the deleted rows.
    if (path === "/api/account/delete")
      db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    return result;
  }
  function change(uid, actor, pairHeader, path, verb, b) {
    return transaction(() => {
      const pairId = ensureContext(uid, actor, pairHeader);
      let result = { ok: true };
      if (path === "/api/profile" && verb === "POST") {
        run("UPDATE users SET name=? WHERE id=?", text(b.name, 80), uid);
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
        const minutes =
            b.goalMinutes === null ? null : number(b.goalMinutes, 1, 10080),
          reunion =
            b.reunionDate == null || b.reunionDate === ""
              ? null
              : day(b.reunionDate);
        run(
          "UPDATE pairs SET goal_minutes=COALESCE(?,goal_minutes),goal_enabled=?,reunion_date=?,goal_updated_at=? WHERE id=?",
          minutes,
          minutes == null ? 0 : 1,
          reunion,
          now(),
          requirePair(pairId),
        );
        if (Object.hasOwn(b, "goalDays"))
          habitStore.setDayGoal(
            pairId,
            b.goalDays == null ? null : number(b.goalDays, 1, 7),
          );
      } else if (path === "/api/journey" && verb === "POST") {
        requirePair(pairId);
        const target =
          b.targetMinutes == null ? null : number(b.targetMinutes, 1, 100000);
        journey.set(
          pairId,
          target == null ? null : activityDay(b.startDay),
          target,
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
          goals.share(uid, "activity", null);
        else if (b.resultShared)
          goals.share(uid, "activity", requirePair(pairId));
        goals.sync(uid, today(b), { goalChanged: true });
      } else if (path === "/api/exercise-goal" && verb === "POST") {
        validate(Object.hasOwn(b, "kcal") && typeof b.shared === "boolean");
        const kcal = b.kcal === null ? null : number(b.kcal, 1, 100000);
        goals.setExerciseGoal(
          uid,
          kcal,
          kcal !== null && b.shared ? requirePair(pairId) : null,
        );
        goals.sync(uid, today(b), { goalChanged: true });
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
        if (current !== null) {
          const date = activityDay(b.date);
          // Correcting or repeating the step updates the entry of that day.
          const existing = one(
            "SELECT id FROM weights WHERE user_id=? AND date=? ORDER BY id LIMIT 1",
            uid,
            date,
          );
          if (existing)
            run("UPDATE weights SET grams=? WHERE id=?", current, existing.id);
          else
            createOnce("weights", undefined, {
              user_id: uid,
              grams: current,
              date,
            });
        }
        habitStore.setWeightGoal(uid, goal);
        goals.syncWeight(uid);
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
        const track = parseTrack(b.track);
        const kcal = energy(b.kcal);
        const workoutId = createOnce(
          "workouts",
          b.id,
          {
            user_id: uid,
            pair_id: b.shared ? requirePair(pairId) : null,
            kind: text(b.kind, 80),
            minutes: number(b.minutes, 1, 1440),
            date: activityDay(b.date),
          },
          { created_at: now() },
        );
        if (workoutId && kcal !== null) goals.setEnergy(workoutId, kcal);
        if (workoutId && track)
          run(
            "INSERT INTO workout_tracks(workout_id,seconds,meters,route) VALUES(?,?,?,?)",
            workoutId,
            track.seconds,
            track.meters,
            track.route,
          );
        goals.sync(uid, b.date);
      } else if (workoutPhotoPath.test(path) && verb === "POST") {
        validate(Object.hasOwn(b, "photo"));
        photos.setForWorkout(
          uid,
          workoutPhotoPath.exec(path)[1],
          parsePhoto(b.photo),
        );
      } else if (path.startsWith("/api/workouts/") && verb === "POST") {
        const workoutId = path.split("/").at(-1);
        const current = one(
          "SELECT kind,minutes,date,pair_id IS NOT NULL AS shared,kcal FROM workouts LEFT JOIN workout_energy ON workout_id=id WHERE id=? AND user_id=?",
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
              current.kcal !== b.expected.kcal)
          )
            fail(
              409,
              "This activity was changed elsewhere. Check the latest details and try again.",
            );
          run(
            "UPDATE workouts SET kind=?,minutes=?,date=? WHERE id=? AND user_id=?",
            text(b.kind, 80),
            number(b.minutes, 1, 1440),
            activityDay(b.date),
            workoutId,
            uid,
          );
          if (Object.hasOwn(b, "kcal"))
            goals.setEnergy(workoutId, energy(b.kcal));
          goals.sync(uid, current.date);
          goals.sync(uid, b.date);
        }
      } else if (path.startsWith("/api/workouts/") && verb === "DELETE") {
        const workoutId = path.split("/").at(-1);
        photos.setForWorkout(uid, workoutId, null);
        const removed = one(
          "DELETE FROM workouts WHERE id=? AND user_id=? RETURNING date",
          workoutId,
          uid,
        );
        goals.sync(uid, removed.date);
      } else if (path === "/api/weights" && verb === "POST") {
        createOnce("weights", b.id, {
          user_id: uid,
          grams: Math.round(number(b.kg, 20, 500, false) * 1000),
          date: activityDay(b.date),
        });
        goals.syncWeight(uid);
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
        mealPosts.add(uid, b.shared ? requirePair(pairId) : null, b);
      } else if (path.startsWith("/api/meal-posts/") && verb === "POST") {
        validate(typeof b.shared === "boolean");
        mealPosts.share(
          uid,
          path.split("/").at(-1),
          b.shared ? requirePair(pairId) : null,
        );
      } else if (path.startsWith("/api/meal-posts/") && verb === "DELETE") {
        mealPosts.remove(uid, path.split("/").at(-1));
      } else if (path === "/api/checkins" && verb === "POST") {
        run(
          "INSERT INTO checkins VALUES(?,?,?,?,?) ON CONFLICT(pair_id,user_id,date) DO UPDATE SET mood=excluded.mood",
          id(),
          requirePair(pairId),
          uid,
          text(b.mood, 80),
          day(b.date),
        );
      } else if (path === "/api/encouragements" && verb === "POST") {
        const timestamp = Date.now();
        const row = {
          pair_id: requirePair(pairId),
          user_id: uid,
          text: text(b.text, 280),
        };
        createOnce("encouragements", b.id, row, () => {
          const recent = one(
            "SELECT COUNT(*) AS count,MAX(date) AS latest FROM encouragements WHERE pair_id=? AND user_id=? AND date>=?",
            row.pair_id,
            uid,
            new Date(timestamp - 864e5).toISOString(),
          );
          if (recent.count >= 10)
            fail(
              429,
              "You have sent several encouragements today. Please try again later.",
            );
          if (recent.latest && Date.parse(recent.latest) > timestamp - 30000)
            fail(
              429,
              "Please wait a moment before sending another encouragement.",
            );
          return { date: new Date(timestamp).toISOString() };
        });
      } else if (path === "/api/dates" && verb === "POST") {
        createOnce(
          "dates",
          b.id,
          {
            pair_id: requirePair(pairId),
            creator_id: uid,
            title: text(b.title, 100),
            date: instant(b.date),
            minutes: number(b.minutes, 1, 240),
          },
          { status: "proposed" },
        );
      } else if (path.startsWith("/api/dates/") && verb === "POST") {
        const did = path.split("/").at(-1),
          d = one(
            "SELECT * FROM dates WHERE id=? AND pair_id=?",
            did,
            requirePair(pairId),
          );
        if (!d) fail(404, "Workout date not found");
        if (
          b.expectedDate !== d.date ||
          b.expectedRevision !== d.schedule_revision
        )
          fail(
            409,
            "This date was changed. Check the latest details and try again.",
          );
        const completed = one(
          "SELECT count(*) AS n FROM participation WHERE date_id=? AND completed=1",
          did,
        ).n;
        if (b.action === "reschedule") {
          if (completed || !["proposed", "accepted"].includes(d.status))
            fail(409, "This action is no longer available for this date.");
          const newDate = instant(b.date);
          const minutes = number(b.minutes, 1, 240);
          validate(
            newDate !== d.date || minutes !== d.minutes,
            "The date is unchanged",
          );
          run(
            "UPDATE dates SET creator_id=?,date=?,minutes=?,status='proposed',schedule_revision=schedule_revision+1 WHERE id=?",
            uid,
            newDate,
            minutes,
            did,
          );
          run("DELETE FROM participation WHERE date_id=?", did);
        } else if (b.action === "accept" || b.action === "decline") {
          if (d.creator_id === uid || d.status !== "proposed")
            fail(409, "This action is no longer available for this date.");
          if (
            b.action === "accept" &&
            Date.parse(d.date) + d.minutes * 60000 < Date.now()
          )
            fail(409, "This date has passed. Suggest a new time instead.");
          run(
            "UPDATE dates SET status=? WHERE id=?",
            b.action === "accept" ? "accepted" : "declined",
            did,
          );
        } else if (b.action === "cancel") {
          if (completed || !["proposed", "accepted"].includes(d.status))
            fail(409, "This action is no longer available for this date.");
          run("UPDATE dates SET status='cancelled' WHERE id=?", did);
          run("DELETE FROM participation WHERE date_id=?", did);
        } else if (["ready", "unready", "complete"].includes(b.action)) {
          if (d.status !== "accepted")
            fail(409, "This action is no longer available for this date.");
          if (b.action === "complete") {
            run(
              "INSERT INTO participation VALUES(?,?,1,NULL) ON CONFLICT(date_id,user_id) DO UPDATE SET completed=1,ready_until=NULL",
              did,
              uid,
            );
            if (
              one(
                "SELECT count(*) AS n FROM participation WHERE date_id=? AND completed=1",
                did,
              ).n === 2
            )
              run("UPDATE dates SET status='completed' WHERE id=?", did);
          } else {
            if (
              one(
                "SELECT completed FROM participation WHERE date_id=? AND user_id=?",
                did,
                uid,
              )?.completed
            )
              fail(409, "Already completed");
            if (
              b.action === "ready" &&
              new Date(d.date).getTime() + d.minutes * 60000 < Date.now()
            )
              fail(409, "The workout date has passed");
            run(
              "INSERT INTO participation VALUES(?,?,0,?) ON CONFLICT(date_id,user_id) DO UPDATE SET ready_until=excluded.ready_until",
              did,
              uid,
              b.action === "ready"
                ? new Date(Date.now() + 15 * 60000).toISOString()
                : null,
            );
          }
        } else fail(400, "Unknown action");
      } else if (path === "/api/meals" && verb === "POST") {
        const mid = createOnce("meals", b.id, {
          pair_id: requirePair(pairId),
          creator_id: uid,
          title: text(b.title, 100),
          date: planDay(b.date),
          notes: b.notes == null || b.notes === "" ? "" : text(b.notes, 1000),
        });
        if (mid)
          run(
            "INSERT INTO meal_state(meal_id,user_id,state) VALUES(?,?,?)",
            mid,
            uid,
            "planned",
          );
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
      } else fail(404, "Action not found");
      return result;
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
    return {
      me: user(uid),
      ...habitStore.ownExport(uid),
      ...goals.own(uid),
      goalResults: goals.exportResults(uid),
      mealPosts: mealPosts.all(uid),
      workouts: query(
        "SELECT id,kind,minutes,date,pair_id IS NOT NULL AS shared,seconds,meters,route,kcal,photo_id AS photoId FROM workouts LEFT JOIN workout_tracks ON workout_tracks.workout_id=id LEFT JOIN workout_photos ON workout_photos.workout_id=id LEFT JOIN workout_energy ON workout_energy.workout_id=id WHERE user_id=?",
        uid,
      ).map(({ seconds, meters, route, ...w }) => ({
        ...w,
        shared: Boolean(w.shared),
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
        "SELECT text,date FROM encouragements WHERE user_id=?",
        uid,
      ),
      dates: query(
        "SELECT title,date,minutes,status FROM dates WHERE creator_id=?",
        uid,
      ),
      meals: query(
        "SELECT title,date,notes FROM meals WHERE creator_id=?",
        uid,
      ),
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
    logout,
    dashboard,
    mutate,
    exportOwn,
    workoutRoute,
    photo: (uid, photoId) => photos.read(uid, getPair(uid), photoId),
    ensureContext,
    close: () => db.close(),
  };
}
