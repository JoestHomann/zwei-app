import { calorieForm } from "./calories-view.mjs";
import {
  asTime,
  escape as e,
  formatNumber as kcal,
  localDay,
  percent,
} from "./domain.mjs";
import {
  cheatWeek,
  dayName,
  dayTotal,
  dishes,
  firstDay,
  hasValues,
  identity,
  isPlain,
  knownFoods,
  mealCalories,
  mealNutrition,
  nutrients,
  planDays,
  productFood,
  searchKnown,
  shiftDay,
  slotOf,
  slots,
  usualFoods,
} from "./diary.mjs";
import {
  dayOutlook,
  isSlotName,
  mealName,
  mealSign,
  recentMeals,
  savedAs,
  savedFor,
  snackIdeas,
} from "./meal-planner.mjs";
import { recipeById, recipes, suits } from "./recipes.mjs";
import {
  fillingRecipe,
  slowerPace,
  weekReview,
  weightChange,
} from "./week.mjs";
import { weightCheck } from "./weight-check.mjs";
import { macroFigures, mealDetails } from "./feed.mjs";
import { album, photoPicker, photosOf } from "./photos.mjs";
import { entryRow, icons, row, section } from "./layout.mjs";

const round = (value) => kcal(Math.round(value));
const energy = (value) =>
  value == null
    ? ""
    : `<span class="metric">${round(value)} <small>kcal</small></span>`;
export const button = (text, action, cls = "secondary", id = "") =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}">${text}</button>`;
export const link = (url, text) =>
  `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
export const amount = (label, name, value, max = 100, required = false) =>
  `<label>${label}<input name="${name}" type="number" min="0" max="${max}" step="any" inputmode="decimal" value="${e(value ?? "")}"${required ? " required" : ""}></label>`;
const macroNames = { protein: "Protein", carbs: "Carbs", fat: "Fat" };
const foodCount = (items) =>
  `${items.length} ${items.length === 1 ? "food" : "foods"}`;
const inSlot = (slot) => (slot === "snack" ? "snacks" : slot);

/* The day */

function week({ posts, plans, goal, cheatDays }, date, oldest) {
  const today = localDay();
  const recent = shiftDay(today, -6);
  // The last seven days, the seven days up to an older one, or the days ahead.
  const first =
    date > today
      ? [today, shiftDay(date, -6)].sort().at(-1)
      : date >= recent
        ? recent
        : shiftDay(date, -6);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(first, i);
    return {
      day,
      eaten: dayTotal(posts, day).energy,
      // A plan from the past that was not ticked off says nothing about that day.
      planned: day < today ? 0 : dayTotal(plans, day).energy,
    };
  });
  const most = Math.max(
    goal.energy ?? 0,
    ...days.map((x) => x.eaten + x.planned),
    1,
  );
  const height = (value) =>
    `style="height:${Math.round((value / most) * 100)}%"`;
  return `<div class="day-week" role="group" aria-label="Seven days">${days
    .map(({ day, eaten, planned }) => {
      const letter = new Date(day + "T12:00:00").toLocaleDateString("en-GB", {
        weekday: "narrow",
      });
      const closed =
        (oldest && day < oldest) || day > shiftDay(today, planDays);
      const values = [
        eaten ? `${round(eaten)} kcal` : "",
        planned ? `${round(planned)} kcal planned` : "",
      ].filter(Boolean);
      const cheat = cheatDays.includes(day);
      return `<button type="button" data-action="nutrition-day" data-id="${day}" aria-pressed="${day === date}" aria-label="${e(dayName(day))}, ${values.join(", ") || (day > today ? "nothing planned" : "nothing recorded")}${cheat ? ", cheat day" : ""}"${closed ? " disabled" : ""}><span class="day-bar">${planned ? `<span class="planned" ${height(planned)}></span>` : ""}<span ${height(eaten)}></span></span><span${cheat ? ' class="cheat-mark"' : ""}>${letter}</span></button>`;
    })
    .join("")}</div>`;
}
function dayNavigation(date, oldest) {
  const last = shiftDay(localDay(), planDays);
  const step = (days, label, symbol, disabled) =>
    `<button type="button" class="day-step" data-action="nutrition-day" data-id="${shiftDay(date, days)}" aria-label="${label}"${disabled ? " disabled" : ""}>${symbol}</button>`;
  return `<div class="day-nav">${step(-1, "Previous day", icons.back, oldest && date <= oldest)}<label class="day-pick"><span>${e(dayName(date))}</span><input type="date" data-diary-date aria-label="Choose a day" value="${date}" max="${last}"${oldest ? ` min="${oldest}"` : ""}></label>${step(1, "Next day", icons.forward, date >= last)}</div>`;
}
function macroGoals(day, goal) {
  return `<dl class="macro-goals">${nutrients
    .map((key) => {
      const eaten = Math.round(day[key] ?? 0);
      const share = percent(eaten, goal[key]);
      return `<div><dt>${macroNames[key]}</dt><dd><span class="metric">${kcal(eaten)}</span> <small>${goal[key] ? `/ ${kcal(goal[key])} ` : ""}g</small></dd>${goal[key] ? `<div class="macro-bar" role="img" aria-label="${share} % of your ${key} goal"><span style="width:${share}%"></span></div>` : ""}</div>`;
    })
    .join("")}</dl>`;
}
const planText = ({ left, proteinLeft }) =>
  left < 0
    ? `Your plan is <strong>${kcal(-left)} kcal</strong> over your goal.`
    : `After your plan: <strong>${kcal(left)} kcal</strong>${proteinLeft > 0 ? ` and <strong>${kcal(proteinLeft)} g protein</strong>` : ""} left.`;
// What is left leads the page, because it answers what a person can still eat.
function summary(options, date, oldest) {
  const { posts, workouts, cheatDays } = options;
  const outlook = dayOutlook(options, date);
  const today = localDay();
  const ahead = date > today;
  // On a coming day, the plan takes the place of what was eaten.
  const day = ahead ? outlook.planned : outlook.eaten;
  // A cheat day has no goal to stay below.
  const goal = cheatDays.includes(date) ? {} : options.goal;
  const eaten = Math.round(day.energy);
  const planned = date < today ? 0 : Math.round(outlook.planned.energy);
  const left = goal.energy ? goal.energy - eaten : null;
  const active = workouts.filter((w) => w.date === date && w.kcal);
  const burned = active.reduce((sum, w) => sum + w.kcal, 0);
  const about = active.some((w) => w.kcalEstimated) ? "about " : "";
  const facts = [
    ...(goal.energy
      ? [
          ...(ahead ? [] : [`${kcal(eaten)} eaten`]),
          ...(planned || ahead ? [`${kcal(planned)} planned`] : []),
          `goal ${kcal(goal.energy)}`,
        ]
      : planned && !ahead
        ? [`${kcal(planned)} planned`]
        : []),
    ...(burned ? [`${about}${round(burned)} burned`] : []),
  ];
  const unit =
    left === null
      ? ahead
        ? "planned"
        : "eaten"
      : left < 0
        ? "over your goal"
        : "left";
  const share = percent(eaten, goal.energy);
  const rest = Math.min(100 - share, percent(planned, goal.energy));
  const bar = goal.energy
    ? `<div class="progress lane-track plan-track" role="img" aria-label="${ahead ? `${share} % of your daily goal planned` : `${share} % of your daily goal${planned ? `, ${percent(planned, goal.energy)} % planned` : ""}`}"><span${ahead ? ' class="planned"' : ""} style="width:${share}%"></span>${planned && !ahead ? `<span class="planned" style="width:${rest}%"></span>` : ""}</div>`
    : "";
  const unknown = ahead ? outlook.planned.unknown : day.unknown;
  return `<section class="meal-total" data-section="Day" aria-label="${e(dayName(date))}">${dayNavigation(date, oldest)}${week(options, date, oldest)}<div class="big">${kcal(left === null ? eaten : Math.abs(left))} <small>kcal ${unit}</small></div>${bar}${facts.length ? `<p class="subtext">${facts.join(" · ")}</p>` : ""}${planned && !ahead && outlook.left !== null ? `<p class="plan-left">${planText(outlook)}</p>` : ""}${macroGoals(day, goal)}${unknown ? `<p class="note">${unknown} ${unknown === 1 ? "meal has" : "meals have"} no energy value.</p>` : ""}</section>`;
}
// Snacks for what the plan leaves open, each planned with one tap.
function snacks(options, date) {
  const ideas = snackIdeas(options, date);
  if (!ideas.length) return "";
  const { left } = dayOutlook(options, date);
  return `<section class="snack-ideas" data-section="Snack ideas"><h2>Room for a snack</h2><p class="subtext">Your plan leaves ${kcal(left)} kcal.</p><ul class="foods">${ideas
    .map((idea) => {
      const name = mealName(idea);
      const grams = idea.title ? "" : `${kcal(idea.items[0].grams)} g`;
      return `<li class="food"><div class="food-open"><span class="entry-text"><strong>${e(name)}</strong><span class="small">${[grams, `${round(idea.energy)} kcal`, idea.protein == null ? "" : `${round(idea.protein)} g protein`, idea.reason].filter(Boolean).join(" · ")}</span></span></div><button type="button" class="food-add" data-action="nutrition-plan-snack" data-id="${e(idea.key)}" aria-label="Plan ${e(name)} as a snack">${icons.plus}</button></li>`;
    })
    .join("")}</ul></section>`;
}

const weightText = ({ days, kg: change }) =>
  change
    ? `${change < 0 ? "Down" : "Up"} ${kcal(Math.abs(change))} kg in ${days} days`
    : `Steady for ${days} days`;
function averageText({ average, goal, cheat, belowNeed }) {
  const over = average - goal;
  return [
    `${kcal(average)} kcal a day${cheat ? " without your cheat day" : ""},`,
    over > 0 ? `${kcal(over)} over your goal` : "on track with your goal",
    over > 0 && belowNeed ? `but less than the ${kcal(belowNeed)} you use` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
// The last week next to the day, so that one day never looks like a failed plan.
function yourWeek(options) {
  const { posts, goal, cheatDays, person } = options;
  if (!goal.energy) return "";
  const today = localDay();
  const review = weekReview(options, today);
  const over = cheatDays.includes(today)
    ? 0
    : Math.round(dayTotal(posts, today).energy) - goal.energy;
  if (over <= 0 && !review.within && !review.yesterday) return "";
  const usual = `your usual goal of ${kcal(goal.energy)} kcal applies again. There is nothing to make up for.`;
  const [title, text] =
    over > 0
      ? ["One day changes little", `Tomorrow ${usual}`]
      : review.yesterday
        ? [
            `Yesterday was ${kcal(review.yesterday)} kcal over`,
            `That is one day. Today ${usual}`,
          ]
        : [];
  const trend = weightChange(person.weights, today);
  const facts = [
    review.average && ["Average", averageText(review)],
    // Without a day within the goal, the count would only discourage.
    review.within && [
      "Within goal",
      [
        `${review.within} of ${review.days} ${review.days === 1 ? "day" : "days"}`,
        review.cheat ? "cheat day not counted" : "",
        review.open ? `${review.open} not fully logged` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    ],
    trend && ["Weight trend", weightText(trend)],
  ].filter(Boolean);
  const recipe = title && fillingRecipe(options);
  // Two proposals at once would contradict each other.
  const slower =
    !weightCheck(options, today)?.kind && slowerPace(options, today);
  return `<section class="recent-days" data-section="Your week"><h2>Your last days</h2>${title ? `<p><strong>${title}</strong><br>${text}</p>` : ""}${
    facts.length
      ? `<dl>${facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}</dl>`
      : ""
  }${
    recipe
      ? `<p>An idea for ${over > 0 ? "tomorrow" : "today"} that keeps you full: <strong>${e(recipe.title)}</strong></p>${button("Show recipe", "nutrition-recipe", "secondary full", recipe.id)}`
      : ""
  }${
    slower
      ? `<div class="slower-pace"><p><strong>Your goal may be too strict</strong><br>Most of the last two weeks were over it. That says more about the goal than about you. ${slower.pace ? `At ${slower.pace} kg a week` : "To keep your weight for now,"} you would have ${kcal(slower.limit)} kcal a day.</p><div class="actions">${button(`Use ${kcal(slower.limit)} kcal`, "nutrition-pace", "secondary", slower.pace)}${button("Keep my goal", "nutrition-pace", "secondary", "keep")}</div></div>`
      : ""
  }</section>`;
}
const choice = (id, text, hint = "", action = "nutrition-check") =>
  button(
    `<strong>${text}</strong>${hint ? `<span class="small">${hint}</span>` : ""}`,
    action,
    "secondary full",
    id,
  );
const session = (count) => `${count} × 30 min`;
// Whether the weight follows the plan, and what could be changed if it does not.
function weightCard(options) {
  const check = weightCheck(options);
  if (!check) return "";
  if (!check.kind)
    return `<section class="weight-check" data-section="Weight check"><h2>Time to weigh yourself</h2><p>${check.last ? `Your last entry is ${check.last} days old. ` : ""}With about two entries a week, ZWEI can tell whether your calorie limit works.</p><form class="form" data-form="weight"><input type="hidden" name="date" value="${localDay()}"><label>Weight in kg<input name="kg" type="number" required min="20" max="500" step="0.1" inputmode="decimal"></label><button class="secondary full" type="submit">Save weight</button></form><p class="note">Only visible to you. Mornings before breakfast compare best.</p></section>`;
  const { kind, change, planned, weeks, cause, eaten, logged, of } = check;
  const { limit } = options.person.caloriePlan;
  const title = {
    gain: "Your weight is going up",
    slow: "You are losing more slowly than planned",
    fast: "You are losing faster than planned",
  }[kind];
  const amount = Math.abs(change);
  const facts = `${amount ? `${change < 0 ? "Down" : "Up"} about ${kcal(amount)} kg` : "Steady"} over ${weeks} weeks. ${planned ? `Your plan was about ${kcal(planned)} kg down.` : "Your plan was to lose a little."}`;
  const reason = {
    gaps: `${logged} of ${of} days were fully logged, so the limit itself may be fine.`,
    over: `You ate about ${kcal(eaten)} kcal a day${check.cheat ? ", cheat days included" : ""}. That is ${kcal(eaten - limit)} over your goal, so a lower one would not help.`,
    under: `You ate about ${kcal(eaten)} kcal a day. Eating up to your goal of ${kcal(limit)} kcal is enough to slow down.`,
    limit:
      kind === "fast"
        ? "You seem to use more than estimated, so you can eat more."
        : "You kept to your limit. You seem to use less than estimated, which is no fault of yours.",
  }[cause];
  const text = {
    log: () => choice("log", "Log more closely for two weeks"),
    slower: ({ pace, limit }) =>
      choice(
        pace,
        pace ? `Plan ${pace} kg a week` : "Keep my weight for now",
        `${kcal(limit)} kcal a day`,
        "nutrition-pace",
      ),
    less: (option) =>
      choice(
        "less",
        `Eat ${kcal(limit - option.limit)} kcal less`,
        `${kcal(option.limit)} kcal a day`,
      ),
    more: (option) =>
      choice(
        "more",
        `Eat ${kcal(option.limit - limit)} kcal more`,
        `${kcal(option.limit)} kcal a day`,
      ),
    move: ({ sessions, minutes }) =>
      choice(
        "move",
        "Move more",
        `${session(sessions)} extra a week, weekly goal ${kcal(minutes)}&nbsp;min`,
      ),
    both: (option) =>
      choice(
        "both",
        "Half and half",
        `${kcal(limit - option.limit)} kcal less and ${session(option.sessions)} extra, weekly goal ${kcal(option.minutes)}&nbsp;min`,
      ),
    keep: () => choice("keep", cause === "under" ? "Got it" : "Change nothing"),
  };
  const seen =
    check.options.some((option) => option.sessions) &&
    options.person.me.personalGoalShared &&
    options.partner;
  return `<section class="weight-check" data-section="Weight check"><h2>${title}</h2><p>${facts} ${reason}</p><div class="weight-choices">${check.options.map((option) => text[option.id](option)).join("")}</div><p class="note">Only visible to you.${seen ? ` You share your weekly activity goal, so ${e(options.partner.name)} would see its new value.` : ""} ZWEI compares again after ${weeks} weeks. If your weight keeps changing without a reason you know, ask your doctor.</p></section>`;
}
const weekday = (date) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long" });
// Shown for today and on a cheat day itself. Other days have nothing to decide.
function cheatDay(cheatDays, date) {
  const today = localDay();
  const { used, opens } = cheatWeek(cheatDays);
  const [title, text, action] =
    date !== today
      ? cheatDays.includes(date)
        ? ["This was your cheat day", "No goal on this day.", ""]
        : []
      : used === today
        ? [
            "Today is your cheat day",
            `Enjoy it! The next one opens ${opens}.`,
            button("Undo", "nutrition-cheat", "secondary", "undo"),
          ]
        : used
          ? [
              `Cheat day used on ${weekday(used)}`,
              `The next one opens ${opens}.`,
              "",
            ]
          : [
              "Cheat day still open",
              "You get one a week. Pick it wisely.",
              button("Use today", "nutrition-cheat", "secondary", "use"),
            ];
  return title
    ? `<section class="cheat-day" aria-label="Cheat day"><p><strong>${title}</strong><span class="small">${text}</span></p>${action}</section>`
    : "";
}
// A reminder at the moment of snacking, once the cheat day of the week is gone.
function snackReminder(cheatDays, slot, date) {
  const today = localDay();
  const { used, opens } = cheatWeek(cheatDays);
  return slot === "snack" && date === today && used && used !== today
    ? `<p class="hint">You had your cheat day on ${weekday(used)}. The next one opens ${opens}.</p>`
    : "";
}

/* Foods and their amounts */

function quickAmounts(food) {
  const [label, portion] = food.portion ?? [];
  const list = [
    ...(portion ? [[portion, `${label} · ${kcal(portion)} g`]] : []),
    ...[50, 100, 150, 200].map((grams) => [grams, `${grams} g`]),
  ].filter(
    ([grams], i, all) => all.findIndex(([other]) => other === grams) === i,
  );
  return list.slice(0, 4);
}
export function amountPreview(food, grams) {
  try {
    const total = mealNutrition([{ ...food, grams }]);
    return [
      `<strong>${round(total.energy)} kcal</strong>`,
      ...nutrients
        .filter((key) => total[key] != null)
        .map((key) => `${macroNames[key]} ${kcal(total[key])} g`),
    ].join(" · ");
  } catch {
    return "Enter an amount in grams.";
  }
}
function amountForm(food, { form, id, submit, extra = "" }) {
  return `<form class="form food-amount" data-form="${form}"><input type="hidden" name="id" value="${e(id)}"><div class="quick-values" role="group" aria-label="Quick amounts">${quickAmounts(
    food,
  )
    .map(
      ([grams, label]) =>
        `<button type="button" class="secondary" data-action="set-grams" data-id="${grams}">${e(label)}</button>`,
    )
    .join(
      "",
    )}</div><label>Amount (grams)<input name="grams" type="number" min="0.1" max="10000" step="any" required inputmode="decimal" enterkeyhint="done" value="${e(food.grams)}"></label><p class="food-preview" data-amount-preview>${amountPreview(food, food.grams)}</p><div class="actions"><button class="primary" type="submit">${submit}</button>${extra}</div></form>`;
}

/* Parts of the day */

function menu(post, partner) {
  const id = e(post.id);
  const item = (label, action, cls = "") =>
    `<button type="button" class="${cls}" data-action="${action}" data-id="${id}">${label}</button>`;
  return `<details class="post-menu" name="post-menu"><summary aria-label="Options for ${e(post.title)}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></summary><div class="post-menu-items">${item("Name, photos and date", "nutrition-edit")}${partner && post.shared ? item("Make private", "nutrition-private") : ""}${item("Delete", "nutrition-delete", "menu-danger")}</div></details>`;
}
// Who sees a meal is always written next to it.
function sharing(post, { partner, savedMeals, naming }) {
  const saved = savedAs(post, savedMeals);
  const status = [
    !partner
      ? ""
      : post.shared
        ? `Shared with ${e(partner.name)}${post.valuesShared === false ? " without values" : ""}`
        : "Only you",
    saved ? `Saved as “${e(saved.title)}”` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const key = `post:${post.id}`;
  const known = post.items.length > 0 || post.energy != null;
  if (naming === key) return nameForm(key, post);
  return `<div class="slot-foot"><span class="small">${status}</span>${known && !saved ? button("Save as meal", "nutrition-name", "secondary", key) : ""}${partner && !post.shared ? button("Share", "nutrition-share", "secondary", post.id) : ""}${menu(post, partner)}</div>`;
}
// Gives a meal a name, to choose it again as a whole.
function nameForm(key, { title }) {
  const name = title && !isSlotName(title) ? title : "";
  return `<form class="form name-meal" data-form="nutrition-save-meal"><input type="hidden" name="id" value="${e(key)}"><label>Name of this meal<input name="title" maxlength="100" required autocomplete="off" enterkeyhint="done" value="${e(name)}" placeholder="e.g. Skyr bowl"></label><div class="actions"><button class="primary" type="submit">Save meal</button>${button("Cancel", "nutrition-name", "secondary")}</div></form>`;
}
// The foods of a saved or planned meal. An empty amount takes a food out.
function contentForm(meal, { form, id, options, submit, extra }) {
  const complete = hasValues(meal.items);
  const known = complete ? knownFoods({ ...options, slot: meal.slot }) : [];
  const usual = usualFoods(known);
  const choices = (label, foods) =>
    foods.length
      ? `<optgroup label="${label}">${foods.map((food) => `<option value="${e(food.key)}">${e(food.name)}</option>`).join("")}</optgroup>`
      : "";
  const value = (label, name) =>
    amount(label, name, meal[name], name === "energy" ? 50000 : 10000);
  return `<form class="form meal-content" data-form="${form}"><input type="hidden" name="id" value="${e(id)}">${form === "nutrition-saved-meal" ? `<label>Name<input name="title" maxlength="100" required value="${e(meal.title)}"></label>` : ""}${
    complete
      ? `<div class="meal-amounts">${meal.items.map((item, i) => `<label><span>${e(item.name)}</span><input name="grams-${i}" aria-label="${e(item.name)}, grams" type="number" min="0.1" max="10000" step="any" inputmode="decimal" value="${e(item.grams)}"><span aria-hidden="true">g</span></label>`).join("")}</div><p class="field-hint">Amounts in grams. Empty an amount to take the food out.</p><div class="split"><label>Add a food<select name="extra"><option value="">None</option>${choices("Usual", usual)}${choices(
          "Products and basics",
          known.filter((food) => !usual.includes(food)),
        )}</select></label>${amount("Amount (g)", "extra-grams", "", 10000)}</div>`
      : `<div class="split">${value("Energy (kcal)", "energy")}${value("Protein (g)", "protein")}${value("Carbs (g)", "carbs")}${value("Fat (g)", "fat")}</div>`
  }<div class="actions"><button class="primary" type="submit">${submit}</button>${extra}</div></form>`;
}
function foodRows(post, editing) {
  return `<ul class="foods">${post.items
    .map((item) => {
      const id = `${post.id}/${item.id}`;
      const open = editing === id;
      return `<li><button type="button" class="food-open" data-action="nutrition-item" data-id="${e(id)}" aria-expanded="${open}"><span class="entry-text"><strong>${e(item.name)}</strong><span class="small">${kcal(item.grams)} g</span></span>${energy((item.grams * item.per100) / 100)}</button>${
        open
          ? amountForm(item, {
              form: "nutrition-item",
              id,
              submit: "Save amount",
              extra: `<button type="button" class="danger" data-action="nutrition-item-remove" data-id="${e(id)}" aria-label="Remove ${e(item.name)}">Remove</button>`,
            })
          : ""
      }</li>`;
    })
    .join("")}</ul>`;
}
function dish(post, view) {
  const { editing } = view;
  const complete = hasValues(post.items);
  return entryRow({
    title: e(post.title),
    meta: [
      post.createdAt && localDay(new Date(post.createdAt)) === post.date
        ? e(asTime(post.createdAt))
        : "",
      post.items.length ? foodCount(post.items) : "",
    ]
      .filter(Boolean)
      .join(" · "),
    value: energy(post.energy),
    attributes: `data-entry="${e(post.id)}"`,
    body: `${complete ? album(photosOf(post), post.title) + macroFigures(post) + foodRows(post, editing) : mealDetails(post)}${button("Eat again", "nutrition-again", "secondary full", post.id)}${sharing(post, view)}`,
  });
}
// What is planned looks lighter than what was eaten and does not count yet.
function planRows(plans, date, { editing, options }) {
  if (!plans.length) return "";
  const open = date <= localDay();
  return `<ul class="foods planned-foods">${plans
    .map((plan) => {
      const id = `plan:${plan.id}`;
      const name = mealName(plan);
      const expanded = editing === id;
      const size =
        !plan.title && plan.items.length === 1
          ? `${kcal(plan.items[0].grams)} g`
          : plan.items.length
            ? foodCount(plan.items)
            : "";
      return `<li class="planned-food">${open ? `<button type="button" class="plan-tick" data-action="nutrition-eaten" data-id="${e(plan.id)}" aria-label="Tick off ${e(name)} as eaten"><span>${icons.check}</span></button>` : ""}<button type="button" class="food-open" data-action="nutrition-item" data-id="${e(id)}" aria-expanded="${expanded}"><span class="entry-text"><strong>${e(name)}</strong><span class="small">${["Planned", size].filter(Boolean).join(" · ")}</span></span>${energy(plan.energy)}</button>${
        expanded
          ? contentForm(plan, {
              form: "nutrition-planned-meal",
              id: plan.id,
              options,
              submit: "Save plan",
              extra: `<button type="button" class="danger" data-action="nutrition-plan-remove" data-id="${e(plan.id)}" aria-label="Remove ${e(name)} from the plan">Remove</button>`,
            })
          : ""
      }</li>`;
    })
    .join(
      "",
    )}</ul>${open && plans.length > 1 ? button("Tick off all", "nutrition-eaten", "secondary full tick-all", plans.map((plan) => plan.id).join(",")) : ""}`;
}
function slotSection(slot, posts, plans, date, view) {
  const { editing } = view;
  const label = slots[slot];
  const sum = (list) =>
    list.reduce((total, entry) => total + (entry.energy ?? 0), 0);
  return `<section class="slot" data-section="${label}"><div class="slot-head"><h2>${label}</h2>${posts.length ? energy(sum(posts)) : plans.length ? `<span class="planned-total">${energy(sum(plans))}</span>` : ""}<button type="button" class="slot-add" data-action="nutrition-add" data-id="${slot}" aria-label="Add food to ${inSlot(slot)}">${icons.plus}</button></div>${posts
    .map((post) =>
      isPlain(post)
        ? `<div class="slot-foods">${foodRows(post, editing)}${sharing(post, view)}</div>`
        : `<div class="entries">${dish(post, view)}</div>`,
    )
    .join("")}${planRows(plans, date, view)}</section>`;
}
const goalRow = (goal, person) => {
  const field = (label, name, max) =>
    `<label>${label}<input name="${name}" type="number" min="1" max="${max}" inputmode="numeric" value="${e(goal[name] ?? "")}"></label>`;
  const set = nutrients.filter((key) => goal[key]);
  return `<div class="card rows">${row(
    "Daily goal · only for you",
    goal.energy
      ? `${kcal(goal.energy)} kcal`
      : set.length
        ? set.map((key) => `${goal[key]} g ${key}`).join(", ")
        : "No goal",
    `<form class="form" data-form="nutrition-goal"><div class="split">${field("Energy (kcal)", "energy", 20000)}${field("Protein (g)", "protein", 1000)}${field("Carbs (g)", "carbs", 2000)}${field("Fat (g)", "fat", 1000)}</div><button class="solid full" type="submit">Save daily goal</button><p class="note">All of them are optional. They are never shown to your partner. Calories burned in activities are not added to it.</p></form>`,
  )}${row(
    "Calculate my calorie limit",
    person.caloriePlan ? "Update" : "Start",
    calorieForm(
      person,
      "calorie-plan",
      '<button class="solid full" type="submit">Set as daily goal</button>',
    ),
  )}</div>`;
};
export function diaryTab(state, options) {
  const { partner, posts, plans, savedMeals, goal, cheatDays, person } =
    options;
  const date = state.date ?? localDay();
  const oldest = firstDay(posts);
  const eaten = posts.filter((post) => post.date === date).reverse();
  const planned = plans.filter((plan) => plan.date === date);
  const view = {
    partner,
    savedMeals,
    naming: state.naming,
    editing: state.open,
    options,
  };
  return `${summary(options, date, oldest)}${snacks(options, date)}${date === localDay() ? weightCard(options) + yourWeek(options) : ""}${cheatDay(cheatDays, date)}<div class="slots">${Object.keys(
    slots,
  )
    .map((slot) =>
      slotSection(
        slot,
        eaten.filter((post) => slotOf(post) === slot),
        planned.filter((plan) => plan.slot === slot),
        date,
        view,
      ),
    )
    .join("")}</div>${goalRow(goal, person)}`;
}

/* A whole meal with a name */

function mealForm(state, partner, lastChoice, planning = false) {
  const { post } = state;
  const complete = hasValues(post.items);
  const value = (label, name) =>
    amount(label, name, post.values[name], name === "energy" ? 50000 : 10000);
  const picker = photoPicker(post.photos, {
    input: "data-post-photo",
    remove: "nutrition-photo-remove",
  });
  const names = post.items.map((item) => e(item.name)).join(", ");
  return `<form class="form" data-form="nutrition-post" data-submission-id="${e(post.id)}">${planning ? "" : picker}<label>${planning ? "What will you eat?" : "What did you eat?"}<input name="title" maxlength="100" required value="${e(post.title)}" placeholder="Rice bowl with chicken"></label>${
    post.editing
      ? `<div class="split"><label>Date<input name="date" type="date" required max="${localDay()}" value="${e(post.date)}"></label><label>Meal<select name="slot">${slotOptions(post.slot)}</select></label></div>`
      : ""
  }${
    complete
      ? `<p class="calculation-total">${names} <strong>${round(mealCalories(post.items))} kcal</strong></p>`
      : `<p class="field-hint">Values of the whole meal, as far as you know them.</p><div class="split">${value("Energy (kcal)", "energy")}${value("Protein (g)", "protein")}${value("Carbs (g)", "carbs")}${value("Fat (g)", "fat")}</div>${names ? `<p class="note">Ingredients: ${names}</p>` : ""}`
  }${partner && !planning ? `<label class="check"><input type="checkbox" name="valuesShared"${(post.valuesShared ?? lastChoice) ? " checked" : ""}><span>Include calories and nutrients when shared<br><span class="field-hint">Without them, ${e(partner.name)} sees the photos, name and ingredients only.</span></span></label>` : ""}${
    post.editing
      ? `<button class="solid full" type="submit">Save changes</button>${button("Cancel", "nutrition-cancel", "secondary full")}`
      : planning
        ? '<button class="solid full" type="submit" value="plan">Plan meal</button>'
        : partner
          ? `<button class="solid full" type="submit" value="share">Share with ${e(partner.name)}</button><button class="secondary full" type="submit" value="private">Save only for me</button>`
          : '<button class="solid full" type="submit" value="private">Save meal</button><p class="note">Only you can see this meal.</p>'
  }</form>`;
}

/* Adding food */

const slotOptions = (active) =>
  Object.entries(slots)
    .map(
      ([id, label]) =>
        `<option value="${id}"${id === active ? " selected" : ""}>${label}</option>`,
    )
    .join("");
const lists = {
  usual: "Usual",
  meals: "My meals",
  products: "Products",
  basics: "Basics",
};
const shownFoods = 30;
const shownMeals = 3;
// Food is planned on a coming day, and today if the person chose so.
export const isPlanning = ({ date, planning }, today = localDay()) =>
  date > today || (planning && (date ?? today) === today);

function photoEstimate(chatgpt) {
  if (!chatgpt) return "";
  if (!chatgpt.connected)
    return `<p class="note">Estimate a dish from a photo with your ChatGPT plan. <a href="#profile">Set up in Profile</a></p>`;
  return `<label class="btn secondary full file-button">Estimate a dish from a photo<input type="file" accept="image/*" data-meal-photo></label><p class="note">Using ChatGPT plan. The photo is sent to OpenAI. ZWEI keeps it only if you save the meal with it. ${link("https://chatgpt.com/settings/usage", "Manage usage")}</p>`;
}
function reviewEstimate(items) {
  return section(
    "Check the estimate",
    `<p class="subtext">Estimates from a photo can be far off. Correct the amounts if you know them better.</p><form class="form" data-form="nutrition-estimate">${items.map((item, i) => `<fieldset class="estimate"><legend>Ingredient ${i + 1}</legend><label class="check"><input type="checkbox" name="use-${i}" checked><span>Include</span></label><label>Name<input name="name-${i}" maxlength="100" required value="${e(item.name)}"></label><div class="split"><label>Grams<input name="grams-${i}" type="number" min="0.1" max="10000" step="any" inputmode="decimal" required value="${e(item.grams)}"></label><label>kcal per 100 g<input name="energy-${i}" type="number" min="0" max="900" step="any" inputmode="decimal" required value="${e(item.per100)}"></label></div></fieldset>`).join("")}<p class="calculation-total">Estimated total <strong data-total>${kcal(mealCalories(items))} kcal</strong></p><button class="primary full" type="submit">Continue</button>${button("Discard", "nutrition-discard", "secondary full")}</form>`,
  );
}
const addButton = (key, label) =>
  `<button type="button" class="food-add" data-action="nutrition-quick-add" data-id="${e(key)}" aria-label="${e(label)}">${icons.plus}</button>`;
// The plus adds the usual amount at once. A tap on the food changes the amount first.
function foodRow(food, { open, eaten, slot, planning }) {
  const portion =
    food.portion?.[1] === food.grams
      ? `${food.portion[0]}, ${kcal(food.grams)} g`
      : `${kcal(food.grams)} g`;
  const times = eaten.get(identity(food));
  const known = food.per100 != null;
  const meta = [
    food.brand && e(food.brand),
    known
      ? `${e(portion)} · ${round((food.grams * food.per100) / 100)} kcal`
      : "Energy not listed",
  ]
    .filter(Boolean)
    .join(" · ");
  const expanded = open === food.key;
  return `<li class="food"><button type="button" class="food-open" data-action="${known ? "nutrition-food" : "nutrition-complete"}" data-id="${e(food.key)}"${known ? ` aria-expanded="${expanded}"` : ""}><span class="entry-text"><strong>${e(food.name)}</strong><span class="small">${meta}${times ? ` · <span class="added">✓ ${planning ? "planned" : "added"}${times > 1 ? ` ${times} ×` : ""}</span>` : ""}</span></span></button>${known ? addButton(food.key, `${planning ? "Plan" : "Add"} ${portion} ${food.name}`) : ""}${
    expanded && known
      ? amountForm(food, {
          form: "nutrition-food-add",
          id: food.key,
          submit: `${planning ? "Plan for" : "Add to"} ${inSlot(slot)}`,
        })
      : ""
  }</li>`;
}
// The plus takes the whole meal. A tap on its name shows what is in it.
function mealRow(meal, { state, options, added }) {
  const { key, items } = meal;
  const name = mealName(meal);
  const expanded = state.open === key;
  const saved = key.startsWith("saved:");
  const meta = [
    meal.date ? e(dayName(meal.date)) : "",
    items.length ? foodCount(items) : "",
    meal.energy == null ? "Energy unknown" : `${round(meal.energy)} kcal`,
  ]
    .filter(Boolean)
    .join(" · ");
  const details = () =>
    state.naming === key
      ? nameForm(key, meal)
      : saved && state.editing === key
        ? contentForm(meal, {
            form: "nutrition-saved-meal",
            id: meal.id,
            options,
            submit: "Save changes",
            extra: button("Cancel", "nutrition-meal-edit"),
          })
        : `<div class="meal-details">${items.length ? `<ul class="recipe-items">${items.map((item) => `<li><span>${e(item.name)}</span><span>${kcal(item.grams)} g</span></li>`).join("")}</ul>` : ""}<div class="actions">${saved ? button("Edit", "nutrition-meal-edit", "secondary", key) + `<button type="button" class="danger" data-action="nutrition-meal-delete" data-id="${e(meal.id)}" aria-label="Delete ${e(name)}">Delete</button>` : button("Save as meal", "nutrition-name", "secondary", key)}</div></div>`;
  return `<li class="food meal"><button type="button" class="food-open" data-action="nutrition-food" data-id="${e(key)}" aria-expanded="${expanded}"><span class="entry-text"><strong>${e(name)}</strong><span class="small">${meta}${added(meal) ? ` · <span class="added">✓ ${isPlanning(state) ? "planned" : "added"}</span>` : ""}</span></span></button>${addButton(key, `${isPlanning(state) ? "Plan" : "Add"} ${name}`)}${expanded ? details() : ""}</li>`;
}
const mealList = (title, rows, more = "") =>
  rows.length
    ? `<div class="meal-list"><h2>${title}</h2>${foodList(rows)}${more}</div>`
    : "";
const recipeMeal = ({ id, title, items }) => ({
  key: `recipe:${id}`,
  title,
  items,
  energy: mealCalories(items),
});
const foodList = (rows) => `<ul class="foods">${rows.join("")}</ul>`;

const resultFood = (product, i) => {
  const food = productFood(product, `result:${i}`);
  return { ...food, grams: food.portion?.[1] ?? 100 };
};
// Finds an offered food or meal again by the key of its row. Meals have a list of items.
export function offered(state, options, key) {
  const { posts, foods, tastes, savedMeals } = options;
  const date = state.date ?? localDay();
  const slot = state.adding;
  if (key.startsWith("result:")) {
    const i = Number(key.slice(7));
    return state.found[i] && resultFood(state.found[i], i);
  }
  const from = (list) => list.find((x) => x.key === key);
  if (key.startsWith("saved:")) return from(savedFor(savedMeals, slot));
  if (key.startsWith("recent:"))
    return from(recentMeals(posts, slot, date, savedMeals));
  if (key.startsWith("dish:")) return from(dishes(posts, tastes));
  if (key.startsWith("recipe:")) {
    const recipe = recipeById.get(key.slice(7));
    return recipe && recipeMeal(recipe);
  }
  return from(knownFoods({ posts, foods, slot, date }));
}

// The part of the page that follows what is typed.
export function addResults(state, options) {
  const { posts, plans, foods, tastes, savedMeals, preferences } = options;
  const slot = state.adding;
  const date = state.date ?? localDay();
  const planning = isPlanning(state);
  // What this list has already put into the open meal.
  const present = (planning ? plans : posts).filter(
    (entry) => entry.date === date && slotOf(entry) === slot,
  );
  const eaten = new Map();
  for (const item of present.flatMap((entry) => entry.items)) {
    const id = identity(item);
    eaten.set(id, (eaten.get(id) ?? 0) + 1);
  }
  const signs = new Set(present.map(mealSign));
  const added = (meal) =>
    signs.has(mealSign(meal)) ||
    (hasValues(meal.items) && meal.items.every((x) => eaten.has(identity(x))));
  const known = knownFoods({ posts, foods, slot, date });
  const rows = (list) =>
    list
      .slice(0, shownFoods)
      .map((food) =>
        foodRow(food, { open: state.open, eaten, slot, planning }),
      );
  const meals = (list) =>
    list.map((meal) => mealRow(meal, { state, options, added }));
  const saved = savedFor(savedMeals, slot);
  const names = new Set(saved.map((meal) => meal.title.toLowerCase()));
  const others = dishes(posts, tastes).filter(
    (meal) => !names.has(meal.title.toLowerCase()),
  );
  const query = state.search.trim();
  if (query) {
    const listed = new Set(others.map((meal) => meal.key));
    const ideas = recipes
      .filter((recipe) => suits(recipe, preferences))
      .map(recipeMeal)
      .filter((meal) => !listed.has(meal.key));
    const own = [
      ...meals(searchKnown(query, [...saved, ...others]).slice(0, 5)),
      ...rows(searchKnown(query, known)),
      ...meals(searchKnown(query, ideas).slice(0, 5)),
    ];
    const codes = new Set(foods.map((food) => food.code).filter(Boolean));
    const found = state.found
      .map((product, i) => [product, i])
      .filter(([product]) => !codes.has(product.code))
      .map(([product, i]) => resultFood(product, i));
    return `${own.length ? foodList(own) : '<p class="empty">Nothing in your foods and basics.</p>'}<p class="search-status" role="status">${e(state.foundStatus)}</p>${found.length ? `${foodList(rows(found))}<p class="note">From ${link("https://de.openfoodfacts.org/", "Open Food Facts")}, a community database (ODbL). Compare the values with the package.</p>` : ""}${state.foundFor === query ? "" : button(`Search all products for “${e(query)}”`, "nutrition-search-all", "secondary full")}`;
  }
  // A scanned product comes first with its amount open.
  const picked =
    state.picked && known.find((food) => food.key === state.picked);
  const content = {
    usual: () => {
      const usual = usualFoods(known).filter((food) => food !== picked);
      const recent = recentMeals(posts, slot, date, savedMeals);
      const shown = state.moreMeals ? 10 : shownMeals;
      const lastMeals = { snack: "Last snacks" }[slot] ?? `Last ${slot}s`;
      const whole = picked
        ? ""
        : mealList(
            "My meals",
            meals(saved.slice(0, shownMeals)),
            saved.length > shownMeals
              ? button(
                  "Show all my meals",
                  "nutrition-list",
                  "secondary full",
                  "meals",
                )
              : "",
          ) +
          mealList(
            slot === "lunch" ? "Last lunches" : lastMeals,
            meals(recent.slice(0, shown)),
            recent.length > shown && !state.moreMeals
              ? button("Show more", "nutrition-more-meals", "secondary full")
              : "",
          );
      return `${whole}${
        usual.length
          ? `${whole ? '<h2 class="list-title">Single foods</h2>' : ""}${foodList(rows(usual))}`
          : '<p class="empty">Foods you add appear here with their last amount. Search, scan a product or start with the basics.</p>'
      }`;
    },
    meals: () =>
      (saved.length
        ? foodList(meals(saved))
        : '<p class="empty">Save a breakfast or any other meal under a name of your own, and add it here with one tap.</p>') +
      mealList("Dishes and recipes", meals(others.slice(0, shownFoods))),
    products: () => {
      const listed = new Set(
        foods.map(({ name, energy }) => identity({ name, per100: energy })),
      );
      const own = known.filter((food) => listed.has(identity(food)));
      return own.length
        ? foodList(rows(own))
        : '<p class="empty">Products you scan or save appear here.</p>';
    },
    basics: () =>
      foodList(
        known
          .filter((food) => food.key.startsWith("basic:"))
          .map((food) =>
            foodRow(food, { open: state.open, eaten, slot, planning }),
          ),
      ) +
      `<p class="note">Weigh food as listed, cooked or dry. Values are ${link("https://fdc.nal.usda.gov/", "USDA estimates")}; package labels may differ.</p>`,
  }[state.list]();
  return `${picked ? foodList(rows([picked])) : ""}<div class="chips" role="group" aria-label="Lists">${Object.entries(
    lists,
  )
    .map(
      ([id, label]) =>
        `<button type="button" class="${id === state.list ? "selected" : "secondary"}" data-action="nutrition-list" data-id="${id}" aria-pressed="${id === state.list}">${label}</button>`,
    )
    .join("")}</div>${content}`;
}

// Whether food was eaten or is planned. Only today can be both.
const modes = (state, today) =>
  (state.date ?? today) === today
    ? `<div class="chips add-mode" role="group" aria-label="Eaten or planned">${[
        ["eaten", "Eaten"],
        ["planned", "Planned"],
      ]
        .map(([id, label]) => {
          const active = (id === "planned") === Boolean(state.planning);
          return `<button type="button" class="${active ? "selected" : "secondary"}" data-action="nutrition-mode" data-id="${id}" aria-pressed="${active}">${label}</button>`;
        })
        .join("")}</div>`
    : "";
function addPage(state, options) {
  const { partner, posts, chatgpt, cheatDays } = options;
  const date = state.date ?? localDay();
  const today = localDay();
  const planning = isPlanning(state);
  const { left } = dayOutlook(options, date);
  const sum = (planning ? options.plans : posts)
    .filter((entry) => entry.date === date && slotOf(entry) === state.adding)
    .reduce((total, entry) => total + (entry.energy ?? 0), 0);
  const status = [
    e(dayName(date)),
    `${round(sum)} kcal${planning ? " planned" : ""}`,
    planning && left !== null
      ? left < 0
        ? `${kcal(-left)} over your goal`
        : `${kcal(left)} left that day`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const lastChoice = lastValuesShared(posts);
  const begun =
    state.post.photos.length > 0 ||
    state.post.title ||
    state.post.items.length > 0 ||
    Object.values(state.post.values).some((x) => x != null && x !== "");
  if (state.estimate)
    return `<div class="heading add-head"><h1 tabindex="-1">Add food</h1></div>${reviewEstimate(state.estimate)}`;
  return `<div class="heading add-head"><h1 tabindex="-1">${planning ? "Plan food" : "Add food"}</h1><button type="button" class="solid" data-action="nutrition-done">Done</button></div>
  ${modes(state, today)}<div class="add-target"><label><span class="sr-only">Meal</span><select data-diary-slot>${slotOptions(state.adding)}</select></label><p class="subtext" role="status">${status}</p></div>
  ${planning ? "" : snackReminder(cheatDays, state.adding, date)}
  <form class="food-search" data-form="food-search" role="search"><input name="search" type="search" enterkeyhint="search" autocomplete="off" maxlength="80" aria-label="Search foods" placeholder="Search foods" value="${e(state.search)}"><button type="button" class="secondary" data-action="nutrition-scan" aria-label="Scan a product">${icons.scan}</button></form>
  <div data-add-results>${addResults(state, options)}</div>
  <div class="card rows add-more"><details class="setting"${begun ? " open" : ""}><summary><span>Enter a whole meal or only calories</span></summary><div class="setting-body">${mealForm(state, partner, lastChoice, planning)}${begun ? button("Discard", "nutrition-cancel", "secondary full") : ""}</div></details></div>
  ${planning ? button("Choose a recipe", "nutrition-tab", "secondary full", "recipes") : photoEstimate(chatgpt)}`;
}
// New meals follow the last choice about sharing calories and nutrients.
export const lastValuesShared = (posts) =>
  posts.find((post) => post.shared)?.valuesShared !== false;

export const inAddPage = (state) =>
  state.tab === "diary" && Boolean(state.adding || state.post.editing);
export function addView(state, options) {
  return state.post.editing
    ? `<div class="heading add-head"><h1 tabindex="-1">Edit meal</h1></div>${mealForm(state, options.partner, lastValuesShared(options.posts))}`
    : addPage(state, options);
}
