import { fail, text, validate } from "./validation.mjs";
import { id, now } from "./primitives.mjs";

// An activity both partners did. Each person keeps an own entry with own duration,
// distance, calories, route and photos, so goals, totals and private values work as for
// any other activity. A link joins the two entries. Type, date and note are the same in
// both, and the app shows them as one. A link with one entry is an open question to the
// partner.
export function migrateTogether(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS together (
  id TEXT PRIMARY KEY,
  pair_id TEXT NOT NULL REFERENCES pairs(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS together_pair ON together(pair_id);
CREATE TABLE IF NOT EXISTS together_workouts (
  workout_id TEXT PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE,
  together_id TEXT NOT NULL REFERENCES together(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS together_workouts_link ON together_workouts(together_id);
-- Without one of its entries, a link has no meaning. The other entry stays.
CREATE TRIGGER IF NOT EXISTS together_ended AFTER DELETE ON together_workouts
BEGIN DELETE FROM together WHERE id=OLD.together_id; END;
-- Activities of the partner a person did not take part in, so that ZWEI asks only once.
CREATE TABLE IF NOT EXISTS together_dismissals (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  PRIMARY KEY(user_id,workout_id)
) STRICT;
CREATE INDEX IF NOT EXISTS together_dismissals_workout ON together_dismissals(workout_id);
`);
}

export const togetherPath = /^\/api\/workouts\/([\w-]{1,80})\/together$/;
const suggestedDays = 7;
const slack = 30 * 60000;

// Whether two entries can be the same activity. Entries without a start time only tell
// the day.
export function sameActivity(a, b) {
  if (a.kind !== b.kind) return false;
  const [from, to] = [a, b].map((w) => Date.parse(w.startedAt ?? ""));
  if (Number.isNaN(from) || Number.isNaN(to)) return a.date === b.date;
  return (
    from <= to + b.minutes * 60000 + slack &&
    to <= from + a.minutes * 60000 + slack
  );
}

export function togetherStore({ query, one, run, createOnce }) {
  const members = (togetherId) =>
    query(
      "SELECT w.id,w.user_id AS ownerId FROM together_workouts JOIN workouts w ON w.id=workout_id WHERE together_id=?",
      togetherId,
    );
  const linkOf = (workoutId) =>
    one(
      "SELECT together_id AS id FROM together_workouts WHERE workout_id=?",
      workoutId,
    )?.id;
  // The entry of the partner, if both have confirmed.
  const other = (workoutId) =>
    members(linkOf(workoutId) ?? "").find((w) => w.id !== workoutId) ?? null;
  // Every linked entry that is visible to the pair, with "asked" or "joined".
  function states(pairId) {
    const rows = query(
      `SELECT l.workout_id AS workoutId,t.id,
         (SELECT COUNT(*) FROM together_workouts WHERE together_id=t.id) AS entries,
         (SELECT COUNT(*) FROM together_workouts x JOIN workouts ON workouts.id=x.workout_id
          WHERE x.together_id=t.id AND workouts.pair_id=t.pair_id) AS visible
       FROM together t JOIN together_workouts l ON l.together_id=t.id WHERE t.pair_id=?`,
      pairId,
    );
    return new Map(
      rows
        .filter((row) => row.entries === row.visible)
        .map((row) => [
          row.workoutId,
          { id: row.id, state: row.entries === 2 ? "joined" : "asked" },
        ]),
    );
  }
  // Pairs of own and shared entries that look like the same activity. The partner never
  // learns about a private entry; only its owner is asked.
  function matches(uid, pairId) {
    if (!pairId) return [];
    const since = new Date(Date.now() - (suggestedDays + 1) * 864e5)
      .toISOString()
      .slice(0, 10);
    const known = states(pairId);
    const recent = query(
      `SELECT id,user_id AS ownerId,kind,minutes,date,COALESCE(started_at,
         (SELECT MAX(started_at) FROM workout_imports WHERE workout_id=workouts.id)) AS startedAt
       FROM workouts WHERE date>=? AND (user_id=? OR pair_id=?) ORDER BY date DESC,created_at DESC,id`,
      since,
      uid,
      pairId,
    ).filter((w) => known.get(w.id)?.state !== "joined");
    const dismissed = (userId, workoutId) =>
      one(
        "SELECT 1 FROM together_dismissals WHERE user_id=? AND workout_id=?",
        userId,
        workoutId,
      );
    const open = recent.filter((w) => w.ownerId === uid);
    const result = [];
    for (const theirs of recent.filter((w) => w.ownerId !== uid)) {
      const at = open.findIndex(
        (mine) =>
          sameActivity(mine, theirs) &&
          !dismissed(uid, theirs.id) &&
          !dismissed(theirs.ownerId, mine.id),
      );
      if (at >= 0)
        result.push({
          workoutId: open.splice(at, 1)[0].id,
          partnerWorkoutId: theirs.id,
        });
    }
    return result;
  }
  // Ends a link. What was answered to the common post moves to the entry it is about.
  function end(workoutId, { removed = false, dismiss = false } = {}) {
    const togetherId = linkOf(workoutId);
    if (!togetherId) return;
    const entries = members(togetherId);
    if (entries.length === 2) {
      const rest = entries.find((w) => w.id !== workoutId);
      const own = entries.find((w) => w.id === workoutId);
      // Separated entries still look alike, so ZWEI must not suggest them again.
      if (dismiss) decline(own.ownerId, rest.id);
      // Nobody cheers for an activity of their own.
      if (removed)
        run(
          "DELETE FROM reactions WHERE post_type='together' AND post_id=? AND user_id=? AND kind<>'reply'",
          togetherId,
          rest.ownerId,
        );
      for (const { ownerId } of entries)
        run(
          "UPDATE reactions SET post_type='workout',post_id=? WHERE post_type='together' AND post_id=? AND user_id=?",
          removed ? rest.id : entries.find((w) => w.ownerId !== ownerId).id,
          togetherId,
          ownerId,
        );
    }
    run("DELETE FROM together WHERE id=?", togetherId);
  }
  // Two notes are kept one below the other, so that nothing written is lost.
  function commonNote(...notes) {
    const note = [...new Set(notes.filter(Boolean))].join("\n");
    if (note.length > 280)
      fail(
        409,
        "Your two notes are too long to combine. Shorten yours first, then try again.",
      );
    return note || null;
  }
  // Joins an own entry to the one the partner asked about, whose details lead.
  function join(togetherId, theirs, mine) {
    if (linkOf(mine.id)) end(mine.id);
    const note = commonNote(theirs.note, mine.note);
    run(
      "UPDATE workouts SET kind=?,date=?,pair_id=?,note=? WHERE id=?",
      theirs.kind,
      theirs.date,
      theirs.pair_id,
      note,
      mine.id,
    );
    run("UPDATE workouts SET note=? WHERE id=?", note, theirs.id);
    run("INSERT INTO together_workouts VALUES(?,?)", mine.id, togetherId);
    run(
      "UPDATE reactions SET post_type='together',post_id=? WHERE post_type='workout' AND post_id IN (?,?)",
      togetherId,
      theirs.id,
      mine.id,
    );
  }
  const entry = (workoutId) =>
    one("SELECT * FROM workouts WHERE id=?", workoutId);
  const decline = (uid, workoutId) =>
    run(
      "INSERT INTO together_dismissals VALUES(?,?) ON CONFLICT DO NOTHING",
      uid,
      workoutId,
    );
  // The entry of the partner that the person has been asked about or could join.
  const partnerEntry = (uid, pairId, workoutId) => {
    const theirs = one(
      "SELECT * FROM workouts WHERE id=? AND pair_id=? AND user_id<>?",
      workoutId,
      pairId,
      uid,
    );
    if (!theirs) fail(404, "This activity is no longer shared.");
    return theirs;
  };
  return {
    states,
    matches,
    other,
    end,
    // Asks the partner to confirm an own activity, which shares it. If the partner has
    // already asked about the same one, both have agreed.
    ask(uid, pairId, workoutId) {
      const mine = one(
        "SELECT * FROM workouts WHERE id=? AND user_id=?",
        workoutId,
        uid,
      );
      if (!mine) fail(404, "Entry not found");
      const known = states(pairId);
      if (known.has(workoutId)) return null;
      const match = matches(uid, pairId).find(
        (x) =>
          x.workoutId === workoutId &&
          known.get(x.partnerWorkoutId)?.state === "asked",
      );
      if (match) {
        join(
          known.get(match.partnerWorkoutId).id,
          entry(match.partnerWorkoutId),
          mine,
        );
        return "joined";
      }
      if (linkOf(workoutId)) end(workoutId);
      run("UPDATE workouts SET pair_id=? WHERE id=?", pairId, workoutId);
      const togetherId = id();
      run("INSERT INTO together VALUES(?,?,?)", togetherId, pairId, now());
      run("INSERT INTO together_workouts VALUES(?,?)", workoutId, togetherId);
      return "asked";
    },
    // Answers the question of the partner. Returns the days whose totals have changed,
    // or null if nothing has.
    answer(uid, pairId, workoutId, body) {
      validate(typeof body.accept === "boolean");
      const theirs = partnerEntry(uid, pairId, workoutId);
      const link = states(pairId).get(workoutId);
      if (!body.accept) {
        if (link?.state === "joined")
          fail(409, "You have already confirmed this activity.");
        decline(uid, workoutId);
        if (link) end(workoutId);
        return null;
      }
      // A repeated confirmation, for example after a lost response.
      if (link?.state === "joined") return null;
      if (!link) fail(409, "This question was withdrawn.");
      if (body.workoutId === undefined || body.workoutId === null) {
        const added = createOnce(
          "workouts",
          undefined,
          {
            user_id: uid,
            kind: theirs.kind,
            minutes: theirs.minutes,
            date: theirs.date,
          },
          { created_at: now() },
        );
        join(link.id, theirs, entry(added));
        return [theirs.date];
      }
      const mine = one(
        "SELECT * FROM workouts WHERE id=? AND user_id=?",
        text(body.workoutId, 80),
        uid,
      );
      if (!mine) fail(404, "Entry not found");
      if (states(pairId).get(mine.id)?.state === "joined")
        fail(409, "This entry already belongs to another activity.");
      join(link.id, theirs, mine);
      return [mine.date, theirs.date];
    },
  };
}
