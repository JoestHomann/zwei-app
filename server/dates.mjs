import { fail, instant, number, text, validate } from "./validation.mjs";
import { id, now } from "./primitives.mjs";

// Someone may start a little early. Before that, a date cannot be completed.
const early = 15 * 60000;
const maxWeeks = 12;

// Workout dates of a pair. The weeks of a repeated date are separate dates that share
// a series, so that one of them can be moved or cancelled on its own.
export function dateStore({ query, one, run, createOnce }) {
  const find = (pairId, dateId) =>
    one(
      "SELECT * FROM dates WHERE id=? AND pair_id=?",
      text(dateId, 80),
      pairId,
    );
  const started = (date) => Date.parse(date.date) - early <= Date.now();
  const complete = (uid, pairId, dateId) => {
    const date = find(pairId, dateId);
    if (!date) fail(404, "Workout date not found");
    if (date.status !== "accepted")
      fail(409, "This action is no longer available for this date.");
    if (!started(date)) fail(409, "This workout date has not started yet.");
    run(
      "INSERT INTO participation VALUES(?,?,1,NULL) ON CONFLICT(date_id,user_id) DO UPDATE SET completed=1,ready_until=NULL",
      date.id,
      uid,
    );
    const done = one(
      "SELECT count(*) AS n FROM participation WHERE date_id=? AND completed=1",
      date.id,
    ).n;
    if (done === 2)
      run("UPDATE dates SET status='completed' WHERE id=?", date.id);
  };
  // The date itself, or with "series" also its later weeks that are still open.
  const targets = (date, series) =>
    series && date.series_id
      ? query(
          "SELECT * FROM dates WHERE series_id=? AND date>=? AND status IN ('proposed','accepted')",
          date.series_id,
          date.date,
        )
      : [date];
  return {
    completeIfOpen(uid, pairId, dateId) {
      const date = find(pairId, dateId);
      if (date?.status === "accepted" && started(date))
        complete(uid, pairId, date.id);
    },
    list: (pairId) =>
      query(
        "SELECT id,creator_id AS creatorId,title,date,minutes,status,schedule_revision AS scheduleRevision,series_id AS seriesId FROM dates WHERE pair_id=? ORDER BY CASE WHEN status IN ('proposed','accepted') AND date>=? THEN 0 ELSE 1 END, CASE WHEN status IN ('proposed','accepted') AND date>=? THEN date END ASC, date DESC LIMIT 100",
        pairId,
        now(),
        now(),
      ).map((d) => ({
        ...d,
        completedBy: query(
          "SELECT user_id FROM participation WHERE date_id=? AND completed=1",
          d.id,
        ).map((x) => x.user_id),
      })),
    propose(uid, pairId, b) {
      const row = {
        pair_id: pairId,
        creator_id: uid,
        title: text(b.title, 100),
        date: instant(b.date),
        minutes: number(b.minutes, 1, 240),
      };
      // Later weeks are sent as instants, because only the device knows how its
      // clock changes between them.
      const repeats = b.repeats ?? [];
      validate(Array.isArray(repeats) && repeats.length < maxWeeks);
      const later = repeats.map(instant);
      validate(
        later.every((date, i) => date > (i ? later[i - 1] : row.date)),
        "Choose dates in order.",
      );
      const series = later.length ? id() : null;
      if (
        !createOnce("dates", b.id, row, {
          status: "proposed",
          series_id: series,
        })
      )
        return false;
      for (const date of later)
        createOnce("dates", undefined, {
          ...row,
          date,
          status: "proposed",
          series_id: series,
        });
      return true;
    },
    act(uid, pairId, dateId, b) {
      const d = one(
        "SELECT * FROM dates WHERE id=? AND pair_id=?",
        dateId,
        pairId,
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
      const unavailable = () =>
        fail(409, "This action is no longer available for this date.");
      const completed = (date) =>
        one(
          "SELECT count(*) AS n FROM participation WHERE date_id=? AND completed=1",
          date.id,
        ).n > 0;
      const open = ["proposed", "accepted"].includes(d.status);
      if (b.action === "reschedule") {
        if (completed(d) || !open) unavailable();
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
          d.id,
        );
        run("DELETE FROM participation WHERE date_id=?", d.id);
      } else if (b.action === "accept" || b.action === "decline") {
        if (d.creator_id === uid || d.status !== "proposed") unavailable();
        if (
          b.action === "accept" &&
          Date.parse(d.date) + d.minutes * 60000 < Date.now()
        )
          fail(409, "This date has passed. Suggest a new time instead.");
        for (const date of targets(d, b.series === true))
          if (date.creator_id !== uid && date.status === "proposed")
            run(
              "UPDATE dates SET status=? WHERE id=?",
              b.action === "accept" ? "accepted" : "declined",
              date.id,
            );
      } else if (b.action === "cancel") {
        if (completed(d) || !open) unavailable();
        for (const date of targets(d, b.series === true)) {
          if (completed(date)) continue;
          run("UPDATE dates SET status='cancelled' WHERE id=?", date.id);
          run("DELETE FROM participation WHERE date_id=?", date.id);
        }
      } else if (b.action === "complete") complete(uid, pairId, d.id);
      else fail(400, "Unknown action");
    },
  };
}
