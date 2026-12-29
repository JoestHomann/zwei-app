import { activityRow } from "./activities.mjs";
import { shiftDay } from "./diary.mjs";
import {
  asDay,
  escape as e,
  formatNumber,
  localDay,
  own,
  weekStart,
} from "./domain.mjs";
import { icons, progressBar } from "./layout.mjs";
import { formatKm } from "./track.mjs";

// The person's own week, day by day, including private activities. Everything is
// calculated on the device from the own entries. Calories never reach the partner.

// The dashboard contains this many of the latest activities.
const listed = 500;
const mondayOf = (day) => localDay(weekStart(new Date(day + "T12:00:00")));
const weekdayOf = (day, options = { weekday: "long" }) =>
  new Date(day + "T12:00:00").toLocaleDateString("en-GB", options);

// `kcal` is null when no activity has a value, so that unknown never looks like zero.
export function sumActivities(items) {
  const known = items.filter((w) => w.kcal != null);
  const add = (key) => items.reduce((sum, w) => sum + (w[key] ?? 0), 0);
  return {
    count: items.length,
    minutes: add("minutes"),
    meters: add("meters") || null,
    kcal: known.length ? add("kcal") : null,
    // An estimate stays an estimate when it is part of a sum.
    estimated: known.some((w) => w.kcalEstimated),
    unknown: items.length - known.length,
  };
}
const metrics = {
  kcal: { label: "Calories", unit: "kcal", none: "no calorie value" },
  minutes: { label: "Minutes", unit: "min", none: "" },
  meters: { label: "Distance", unit: "km", none: "no distance" },
};
export const isMetric = (name) => Object.hasOwn(metrics, name);

// The first week that can be shown. A full list may end in the middle of a week.
function firstWeek(mine, today) {
  const first = mine.reduce((a, w) => (a < w.date ? a : w.date), today);
  return mine.length >= listed ? shiftDay(mondayOf(first), 7) : mondayOf(first);
}

export function activeWeek(d, { day = null, metric = null } = {}, now) {
  const today = localDay(now);
  const mine = own(d, d.workouts).map((w) => ({
    ...w,
    date: w.date.slice(0, 10),
  }));
  const oldest = firstWeek(mine, today);
  const selected = day && day <= today && day >= oldest ? day : today;
  const start = mondayOf(selected);
  const current = start === mondayOf(today);
  const between = (from, to) =>
    mine.filter((w) => w.date >= from && w.date <= to);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(start, i);
    return { date, ...sumActivities(between(date, date)) };
  });
  const total = sumActivities(between(start, shiftDay(start, 6)));
  // The running week is compared up to the same weekday, so that a Tuesday does not
  // have to compete with a whole week.
  const last = current ? today : shiftDay(start, 6);
  const previous =
    shiftDay(start, -7) >= oldest
      ? sumActivities(between(shiftDay(start, -7), shiftDay(last, -7)))
      : null;
  const chosen = isMetric(metric)
    ? metric
    : mine.length && mine.every((w) => w.kcal == null)
      ? "minutes"
      : "kcal";
  const active = days.filter((x) => x.count);
  // Days with a missing calorie value would pull the average down.
  const counted = chosen === "kcal" ? active.filter((x) => !x.unknown) : active;
  const value = (sums) => sums[chosen] ?? 0;
  const sameDays = sumActivities(between(start, last));
  const comparable =
    previous && (chosen !== "kcal" || !(previous.unknown || sameDays.unknown));
  return {
    today,
    selected,
    start,
    current,
    metric: chosen,
    days,
    items: between(selected, selected),
    total,
    activeDays: active.length,
    average: counted.length
      ? counted.reduce((sum, x) => sum + value(x), 0) / counted.length
      : null,
    difference: comparable ? value(sameDays) - value(previous) : null,
    differenceEstimated: Boolean(sameDays.estimated || previous?.estimated),
    until: last,
    earlier: start > oldest,
  };
}

// The day to open after moving by a number of weeks: today, or the last active day.
export function dayInWeek(d, state, weeks, now) {
  const { start, today } = activeWeek(d, state, now);
  const first = shiftDay(start, weeks * 7);
  const last = shiftDay(first, 6);
  if (last >= today) return null;
  return (
    own(d, d.workouts)
      .map((w) => w.date.slice(0, 10))
      .filter((date) => date >= first && date <= last)
      .reduce((a, b) => (a > b ? a : b), "") || last
  );
}

const number = (metric, value) =>
  metric === "meters" ? formatKm(value) : formatNumber(Math.round(value));
// A measurement with its unit. Estimated calories always say so.
const measured = (metric, value, estimated) =>
  value == null
    ? "–"
    : `${metric === "kcal" && estimated ? "<small>about</small> " : ""}${number(metric, value)} <small>${metrics[metric].unit}</small>`;
const spoken = (metric, sums) => {
  if (!sums.count) return "no activity";
  if (sums[metric] == null) return metrics[metric].none;
  return `${metric === "kcal" && sums.estimated ? "about " : ""}${number(metric, sums[metric])} ${metrics[metric].unit}${metric === "kcal" && sums.unknown ? ", incomplete" : ""}`;
};
const short = (metric, sums) => {
  if (!sums.count) return "";
  if (sums[metric] == null) return "–";
  if (metric === "meters") return formatNumber(sums.meters / 1000);
  return `${metric === "kcal" && sums.estimated ? "~" : ""}${number(metric, sums[metric])}`;
};
const figure = (label, value) =>
  `<div><dt>${label}</dt><dd class="value">${value}</dd></div>`;

function navigation({ start, today, current, earlier }) {
  const step = (weeks, label, symbol, enabled) =>
    `<button type="button" class="day-step" data-action="week-step" data-id="${weeks}" aria-label="${label}"${enabled ? "" : " disabled"}>${symbol}</button>`;
  const title = current
    ? "This week"
    : start === shiftDay(mondayOf(today), -7)
      ? "Last week"
      : `${asDay(start)} – ${asDay(shiftDay(start, 6))}`;
  return `<div class="day-nav">${step(-1, "Previous week", icons.back, earlier)}<strong class="day-pick">${title}</strong>${step(1, "Next week", icons.forward, !current)}</div>`;
}
const choices = (chosen) =>
  `<div class="chips week-metrics" role="group" aria-label="Show in the chart">${Object.entries(
    metrics,
  )
    .map(
      ([key, { label }]) =>
        `<button type="button" class="${key === chosen ? "selected" : "secondary"}" data-action="week-metric" data-id="${key}" aria-pressed="${key === chosen}">${label}</button>`,
    )
    .join("")}</div>`;
function chart({ days, metric, selected, today }) {
  const most = Math.max(1, ...days.map((x) => x[metric] ?? 0));
  return `<div class="day-week" role="group" aria-label="${metrics[metric].label} by day">${days
    .map(
      (x) =>
        `<button type="button" data-action="week-day" data-id="${x.date}" aria-pressed="${x.date === selected}" aria-label="${weekdayOf(x.date)}, ${x.date > today ? "still to come" : spoken(metric, x)}"${x.date > today ? " disabled" : ""}><span class="bar-value">${short(metric, x)}</span><span class="day-bar"><span style="height:${Math.round(((x[metric] ?? 0) / most) * 100)}%"></span></span><span>${weekdayOf(x.date, { weekday: "short" })}</span></button>`,
    )
    .join("")}</div>`;
}
const missing = (count, hasWeight) =>
  `${count === 1 ? "One activity has" : `${count} activities have`} no calorie value. ${hasWeight ? "Open the activity to enter it." : "Record your weight above, then ZWEI can estimate most of them."}`;
function dayDetails(d, { selected, today, items }) {
  const sums = sumActivities(items);
  const title =
    selected === today
      ? "Today"
      : weekdayOf(selected, { weekday: "long", day: "numeric", month: "long" });
  const calories =
    sums.kcal == null
      ? ""
      : `<div class="big">${measured("kcal", sums.kcal, sums.estimated)}</div><p class="subtext">burned in ${sums.unknown ? `${sums.count - sums.unknown} of ` : ""}${sums.count === 1 ? "one activity" : `${sums.count} activities`}</p>`;
  return `<div class="week-part"><h3>${title}</h3>${
    items.length
      ? `${calories}${sums.unknown ? `<p class="small">${missing(sums.unknown, d.weights.length > 0)}</p>` : ""}<dl class="figures">${figure("Active time", measured("minutes", sums.minutes))}${figure("Distance", measured("meters", sums.meters))}</dl><ul class="activities">${items
          .map((w) =>
            activityRow(d, w, {
              facts: [
                `${w.minutes} min`,
                w.meters && `${formatKm(w.meters)} km`,
              ],
              value:
                w.kcal == null
                  ? '<span class="small">No calories</span>'
                  : `<span class="metric">${measured("kcal", w.kcal, w.kcalEstimated)}</span>`,
            }),
          )
          .join("")}</ul>`
      : `<p class="subtext">${selected === today ? "Nothing recorded yet." : "No activity on this day."}</p>`
  }</div>`;
}
function change(metric, value, estimated) {
  if (value == null) return "–";
  const amount = measured(metric, Math.abs(value), estimated);
  if (!Number(number(metric, Math.abs(value)).replaceAll(",", "")))
    return "Same";
  return amount.replace(/(?=\d)/, value > 0 ? "+" : "−");
}
function goalLine(d, { total, current, start }) {
  const goal = d.me.personalGoalMinutes;
  if (!current)
    // The goal of that time is not known, only whether it was reached.
    return (d.goalResults ?? []).some(
      (x) => x.ownerId === d.me.id && x.week === start && x.kind !== "exercise",
    )
      ? '<div class="goal-line"><span>✓ Weekly goal reached</span></div>'
      : "";
  if (!goal) return "";
  const left = goal - total.minutes;
  return `${progressBar(total.minutes, goal, "Your weekly goal")}<div class="goal-line"><span>${formatNumber(total.minutes)} of ${formatNumber(goal)} min</span><span>${left > 0 ? `${formatNumber(left)} min to go` : "✓ Goal reached"}</span></div>`;
}
function weekDetails(d, week) {
  const { metric, total, average, difference, current, until } = week;
  const line = (label, value) =>
    `<div class="row"><dt>${label}</dt><dd class="metric">${value}</dd></div>`;
  const other = current
    ? `Compared with last week${until === shiftDay(week.start, 6) ? "" : ` up to ${weekdayOf(until)}`}`
    : "Compared with the week before";
  return `<div class="week-part"><h3>${current ? "Week so far" : "Whole week"}</h3><p class="subtext">${
    total.count
      ? `${total.count} ${total.count === 1 ? "activity" : "activities"} on ${week.activeDays} ${week.activeDays === 1 ? "day" : "days"}`
      : "No activity in this week"
  }</p>${goalLine(d, week)}<dl class="week-facts">${line("Total", total.count ? measured(metric, total[metric], total.estimated) : "–")}${line("Per active day", measured(metric, average, total.estimated))}${line(other, change(metric, difference, week.differenceEstimated))}</dl>${metric === "kcal" && total.unknown ? `<p class="small">${missing(total.unknown, d.weights.length > 0)}</p>` : ""}</div>`;
}
export function activeWeekView(d, state, now = new Date()) {
  const week = activeWeek(d, state, now);
  // A calculated limit already contains exercise, so nothing may be added to it.
  const included =
    d.caloriePlan && d.caloriePlan.limit === d.nutritionGoal?.energy;
  return `${navigation(week)}${choices(week.metric)}${chart(week)}${dayDetails(d, week)}${weekDetails(d, week)}<p class="note">Calories burned in activities, without what your body uses at rest. Only you can see them.${included ? " Your calorie limit already includes exercise, so do not add them on top." : ""}</p>`;
}
