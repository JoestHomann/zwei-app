import { calendarEvent } from "./calendar.mjs";
import { deliverFile, shareText } from "./share.mjs";
import { request, ApiError } from "./api.mjs";
import { createUpdateWatch, runningVersion } from "./update.mjs";
import {
  createInviteKeeper,
  createSessionBinding,
  deviceActorKey,
} from "./session.mjs";
import { createPushDevice } from "./push.mjs";
import { maxGpxSize, readGpx } from "./gpx.mjs";
import { createRecorder, randomId } from "./recorder.mjs";
import { animateFigures } from "./figure.mjs";
import { createTrainer } from "./trainer.mjs";
import { enteredTraining, plannedWorkout } from "./training-view.mjs";
import { createScanner } from "./scanner.mjs";
import { drawMap } from "./map.mjs";
import { decodeRoute } from "./track.mjs";
import {
  applyDrafts,
  captureDrafts,
  isDirty,
  reconcileDrafts,
  submissionId,
  newSubmissionId,
} from "./drafts.mjs";
import {
  activityRoute,
  escape,
  nudgeText,
  own,
  localDay,
  routeHash,
  safeTab,
  deviceTimeZone,
  localInstant,
  scheduleTimes,
  weeklyRepeats,
} from "./domain.mjs";
import {
  nutritionView,
  newMealPost,
  mealFrom,
  newNutritionState,
  recipeSlot,
  repeatedMeal,
  reviewedIngredients,
  mealCalories,
  mealNutrition,
  kcal,
} from "./nutrition.mjs";
import {
  dayName,
  hasValues,
  identity,
  knownFoods,
  slotAt,
  slotOf,
  slots,
} from "./diary.mjs";
import { mealBody, snackIdeas } from "./meal-planner.mjs";
import {
  addResults,
  isPlanning,
  amountPreview,
  lastValuesShared,
  offered,
} from "./diary-view.mjs";
import {
  defaultPreferences,
  exclusions,
  dislikableFoods,
  likableFoods,
  recipeById,
} from "./recipes.mjs";
import { dayInWeek } from "./active-week.mjs";
import { activityCollection, activityPage } from "./activities.mjs";
import { hasShare, newShare } from "./moments.mjs";
import { createPhotoViewer, maxPhotos } from "./photos.mjs";
import { createPictureEditor } from "./picture.mjs";
import { createReactions, withReaction } from "./reactions.mjs";
import { isJoined, togetherRequests } from "./together.mjs";
import { suggestRecipes } from "./suggestions.mjs";
import {
  auth,
  connectionProblem,
  nav,
  today,
  activity,
  plan,
  waitingProposals,
  profile,
  workoutForm,
  versionStatus,
  versionSummary,
  displaySummary,
  dateKind,
  weekSection,
} from "./views.mjs";
import { enteredPlan, limitPreview } from "./calories-view.mjs";
import { weightCheck } from "./weight-check.mjs";
import { firstOpenStep, setup, setupSteps } from "./setup.mjs";

const main = document.querySelector("#main"),
  navNode = document.querySelector("#nav"),
  noticeNode = document.querySelector("#notice"),
  context = document.querySelector("#header-context");
const noticeMessage = document.createElement("span");
noticeMessage.setAttribute("role", "status");
noticeMessage.setAttribute("aria-live", "polite");
const noticeReload = document.createElement("button");
noticeReload.id = "notice-reload";
noticeReload.type = "button";
noticeReload.className = "secondary";
noticeReload.textContent = "Reload app";
noticeReload.hidden = true;
noticeReload.addEventListener("click", () => location.reload());
noticeNode.removeAttribute("role");
noticeNode.removeAttribute("aria-live");
noticeNode.replaceChildren(noticeMessage, noticeReload);
const updateReady = "A new version of ZWEI is ready.";
const view = { today, activity, plan };
const displayKey = "zwei-display-v1";
let displayPreferences = { largeText: false, highContrast: false };
try {
  const saved = JSON.parse(localStorage.getItem(displayKey));
  displayPreferences = {
    largeText: saved?.largeText === true,
    highContrast: saved?.highContrast === true,
  };
} catch {
  // Display settings still work for this session if storage is unavailable.
}
function applyDisplayPreferences() {
  document.documentElement.dataset.largeText = String(
    displayPreferences.largeText,
  );
  document.documentElement.dataset.highContrast = String(
    displayPreferences.highContrast,
  );
}
applyDisplayPreferences();
let invite = null;
// Shown once after it was created. Only its digest is stored on the server.
let importKey = null;
let data = null,
  mode = "login",
  authToken = null,
  locked = false,
  recovery = false,
  busy = false,
  generation = 0,
  refreshInFlight = false;
const sessionBinding = createSessionBinding(
  () => sessionStorage,
  () => localStorage,
);
const storedActor = sessionBinding.actor;
const pushDevice = createPushDevice({ request });
const pushState = () => (data?.push ? pushDevice.state(data.me.id) : null);
const inviteKeeper = createInviteKeeper(() => localStorage);
const historyOptions = {
  // Chosen in the collection of activities.
  filter: "all",
  // The day and the measurement chosen in the own week. No day means today.
  week: { day: null, metric: null },
  editingId: null,
  openEntries: new Set(),
  share: newShare(),
};
// Loaded routes of the signed-in account, in memory only.
const routes = new Map();
// Loaded photos as object URLs, in memory only and discarded with the private view.
let photos = new Map();
// Loaded pictures of people, shown at once so that initials do not flash.
const avatarUrls = new Map();
// Photos known to be upright. They get a taller frame, also when rendered again.
const uprightPhotos = new Set();
let photoObserver = null;
const recorder = createRecorder({
  root: document.querySelector("#recorder"),
  app: document.querySelector("#app"),
  save: saveRecording,
});
const trainer = createTrainer({
  root: document.querySelector("#trainer"),
  app: document.querySelector("#app"),
  save: saveRecording,
  exclude: (exercises) => excludeExercises(exercises, true),
});
animateFigures();
const scanner = createScanner({
  root: document.querySelector("#scanner"),
  app: document.querySelector("#app"),
});
const pictureEditor = createPictureEditor({
  root: document.querySelector("#picture"),
  save: savePicture,
});
const photoViewer = createPhotoViewer({
  root: document.querySelector("#photo-viewer"),
  load: loadPhoto,
});
const reactions = createReactions({
  root: document.querySelector("#reactions"),
  posts: main,
  read: () => data,
  react,
});
const excludeExercises = (exercises, excluded) =>
  mutate("/training-exclusions", {
    body: { exercises, excluded },
    success: excluded
      ? "ZWEI will not plan it again. You find it in your plan under Exercises you left out."
      : "ZWEI plans this exercise again.",
  });
// Shows the emoji at once and takes it back if the server refuses it.
async function react(key, emoji) {
  if (!data || busy) return;
  const shown = data;
  const before = data.reactions;
  const [postType, postId] = key.split("|");
  // A reply that is being written stays.
  const keepReplies = () => (pendingDrafts = captureDrafts(main));
  let saved = false;
  data.reactions = withReaction(data, key, emoji);
  keepReplies();
  render();
  await mutate("/reactions", {
    body: { postType, postId, emoji },
    silent: true,
    onSuccess: () => {
      saved = true;
      keepReplies();
    },
  });
  if (saved || data !== shown) return;
  data.reactions = before;
  keepReplies();
  render();
}
// Tells whether the partner still has to confirm. Read after the data was loaded again.
const askedMessage = (id) =>
  ({
    asked: `${data?.pair?.partner.name} is asked to confirm.`,
    joined: "You both confirmed it.",
  })[data?.workouts.find((w) => w.id === id)?.together];
const savedMessage = (id) => () =>
  ["Activity saved!", askedMessage(id)].filter(Boolean).join(" ");
// Returns a message when the recording could not be saved yet.
async function saveRecording({ startedAt, imported, ...entry }) {
  const waiting =
    "No connection to ZWEI. Your recording is kept on this device. Try saving again when you are online.";
  if (recovery && storedActor()) await refresh({ quiet: true });
  if (!data || busy || locked || recovery) return waiting;
  let saved = false;
  await mutate("/workouts", {
    body: {
      ...entry,
      date: localDay(new Date(startedAt)),
      // Lets the server recognize an activity that was already imported.
      ...(imported ? { startedAt: new Date(startedAt).toISOString() } : {}),
      // Helps to find out whether both recorded the same activity.
      recordedAt: new Date(startedAt).toISOString(),
    },
    success: savedMessage(entry.id),
    onSuccess: () => (saved = true),
  });
  if (saved) return "";
  return data && !recovery && !locked ? noticeMessage.textContent : waiting;
}
// The chosen part of the picture stays open until it is saved.
async function savePicture(photo) {
  const waiting =
    "No connection to ZWEI. Your picture is not saved yet. Try again when you are online.";
  if (recovery && storedActor()) await refresh({ quiet: true });
  if (!data || busy || locked || recovery) return waiting;
  let saved = false;
  await mutate("/profile/photo", {
    body: { photo },
    timeout: 60000,
    success: "Profile picture saved.",
    onSuccess: () => (saved = true),
  });
  if (saved) return "";
  return data && !recovery && !locked ? noticeMessage.textContent : waiting;
}
async function chooseProfilePhoto(file) {
  // Returning from the photo library often refreshes the data in the meantime.
  const actor = data.me.id;
  const sameAccount = () => !locked && storedActor() === actor;
  try {
    await pictureEditor.open(file, sameAccount);
  } catch {
    if (sameAccount()) notice(unreadablePhoto, true);
  }
}
async function reviewGpx(file) {
  const binding = data;
  try {
    if (file.size > maxGpxSize) throw new Error("This file is too large.");
    const text = await file.text();
    if (data !== binding || busy || locked) return;
    const imported = readGpx(text, { id: randomId(), actorId: data.me.id });
    notice("");
    recorder.review(imported, data.pair?.partner.name);
  } catch (err) {
    if (data === binding && !locked) notice(err.message, true);
  }
}
let nutrition = newNutritionState();
const ownMeals = () => own(data, data.mealPosts);
const diaryOptions = () => ({
  chatgpt: data.chatgpt,
  partner: data.pair?.partner,
  posts: ownMeals(),
  plans: data.mealPlan ?? [],
  savedMeals: data.savedMeals ?? [],
  goal: data.nutritionGoal,
  cheatDays: data.cheatDays,
  workouts: own(data, data.workouts),
  tastes: data.recipeTastes,
  preferences: data.foodPreferences,
  foods: data.foods,
  person: data,
});
const suggestedRecipes = () =>
  suggestRecipes({
    userId: data.me.id,
    posts: ownMeals(),
    foods: data.foods,
    tastes: data.recipeTastes,
    preferences: data.foodPreferences,
  }).map((recipe) => recipe.id);
const openDay = () => nutrition.date ?? localDay();
// Null keeps following the current day.
const setDay = (date) =>
  (nutrition.date = !date || date === localDay() ? null : date);
function resetMeal() {
  nutrition.post = newMealPost();
}
function showAdding(slot) {
  Object.assign(nutrition, {
    tab: "diary",
    adding: slot,
    open: null,
    picked: null,
    list: "usual",
    planning: false,
    naming: null,
    editing: null,
    moreMeals: false,
    search: "",
    found: [],
    foundFor: "",
    foundStatus: "",
  });
}
function closeAdding() {
  showAdding(null);
  render();
  window.scrollTo(0, 0);
  main.querySelector("h1")?.focus({ preventScroll: true });
}
// Opens the amount of a saved product, wherever it was chosen.
function useFood(id) {
  const chosen = data.foods.find((food) => food.id === id);
  const same = ({ name, energy }) => identity({ name, per100: energy });
  // Products with the same name and energy are listed once.
  const listed = data.foods.find((food) => same(food) === same(chosen));
  const { planning } = nutrition;
  showAdding(nutrition.adding ?? slotAt());
  // A product scanned for the plan stays one for the plan.
  nutrition.planning = planning;
  nutrition.open = nutrition.picked = `food:${listed.id}`;
  render();
  window.scrollTo(0, 0);
  main.querySelector('.food-amount [name="grams"]')?.select();
}
// The identifiers of one tap stay the same until the server has confirmed it.
const pendingIds = (key, count) =>
  (nutrition.pending[key] ??= Array.from({ length: count }, newSubmissionId));
// The part of the day and the day something is planned for, in words.
function planTime(slot, date) {
  const part = slot === "snack" ? "snacks" : slot;
  const day = dayName(date);
  if (day === "Today") return part;
  return day === "Tomorrow" ? `${part} tomorrow` : `${part} on ${day}`;
}
// Plans a food or a whole meal. It counts only once it is ticked off. Returns whether
// the server has it.
async function planMeal(key, meal, { date = openDay(), slot } = {}) {
  const state = nutrition;
  const pendingKey = ["plan", date, slot, key].join("|");
  const [id] = pendingIds(pendingKey, 1);
  let saved = false;
  await mutate("/meal-plan", {
    body: { id, date, slot, title: meal.title ?? null, ...mealBody(meal) },
    success: `Planned for ${planTime(slot, date)}.`,
    onSuccess: () => {
      delete state.pending[pendingKey];
      state.open = state.picked = null;
      saved = true;
    },
  });
  return saved;
}
// Adds foods to the open day. Returns whether the server has them.
async function logFoods(key, items, name) {
  const state = nutrition;
  const { adding: slot } = state;
  const pendingKey = [openDay(), slot, key].join("|");
  const ids = pendingIds(pendingKey, items.length);
  let saved = false;
  await mutate("/diary", {
    body: {
      date: openDay(),
      slot,
      valuesShared: lastValuesShared(ownMeals()),
      items: items.map(({ name, grams, per100, protein, carbs, fat }, i) => ({
        id: ids[i],
        name,
        grams,
        per100,
        protein,
        carbs,
        fat,
      })),
    },
    success: `${name} added to ${slots[slot].toLowerCase()}.`,
    onSuccess: () => {
      delete state.pending[pendingKey];
      state.open = state.picked = null;
      saved = true;
    },
  });
  return saved;
}
// Saves a dish again under its own name, privately until it is shared.
async function logDish({ key, ...dish }, slot) {
  const state = nutrition;
  const date = openDay();
  const pendingKey = [date, slot, key].join("|");
  const [id] = pendingIds(pendingKey, 1);
  let saved = false;
  await mutate("/meal-posts", {
    body: {
      ...repeatedMeal(dish),
      id,
      date,
      slot,
      shared: false,
      valuesShared: lastValuesShared(ownMeals()),
    },
    success: `${dish.title} added to ${slots[slot].toLowerCase()}.`,
    onSuccess: () => {
      delete state.pending[pendingKey];
      saved = true;
    },
  });
  return saved && id;
}
// Adds an offered food with an amount, or a whole meal, to what was eaten or planned.
async function addOffered(key, grams) {
  const state = nutrition;
  const chosen = offered(state, diaryOptions(), key);
  if (!chosen) return;
  const planning = isPlanning(state);
  const slot = state.adding;
  if (chosen.items) {
    if (planning) await planMeal(key, chosen, { slot });
    else if (chosen.title) await logDish(chosen, slot);
    else await logFoods(key, chosen.items, "The same foods");
  } else {
    // A product found elsewhere is kept, so it is recognized the next time.
    const product =
      key.startsWith("result:") && state.found[Number(key.slice(7))];
    if (product && !(await saveFood(product, ""))) return;
    const food = { ...chosen, grams: grams ?? chosen.grams };
    const entry = `${key}|${food.grams}`;
    if (planning) await planMeal(entry, { items: [food] }, { slot });
    else await logFoods(entry, [food], food.name);
  }
  if (!data || nutrition !== state) return;
  Array.from(main.querySelectorAll(".food-add"))
    .find((el) => el.dataset.id === key)
    ?.focus({ preventScroll: true });
}
// The meal that is getting a name: one from the diary or one on offer.
function namedMeal(key) {
  if (!key.startsWith("post:")) return offered(nutrition, diaryOptions(), key);
  const post = ownMeals().find((meal) => meal.id === key.slice(5));
  return post && { ...post, slot: slotOf(post) };
}
// The foods of a saved or planned meal with the amounts of its form.
function changedContent(meal, v) {
  if (!hasValues(meal.items)) {
    const optional = (value) => (value ? Number(value) : null);
    return mealBody({
      items: meal.items,
      energy: optional(v.energy),
      protein: optional(v.protein),
      carbs: optional(v.carbs),
      fat: optional(v.fat),
    });
  }
  const items = meal.items
    .map((item, i) => ({ ...item, grams: Number(v[`grams-${i}`]) }))
    .filter((item) => item.grams);
  const extra =
    v.extra &&
    knownFoods({ ...diaryOptions(), slot: meal.slot }).find(
      (food) => food.key === v.extra,
    );
  if (extra)
    items.push({ ...extra, grams: Number(v["extra-grams"]) || extra.grams });
  return items.length ? mealBody({ items }) : null;
}
// Shows a meal that was just added in the diary, ready to be corrected or shared.
function showDish(id) {
  if (!id || !data) return;
  showAdding(null);
  historyOptions.openEntries.add(id);
  render();
  main
    .querySelector(`[data-entry="${id}"]`)
    ?.scrollIntoView({ block: "center" });
}
// Renders only what follows the search field, so that typing is not interrupted.
function showResults() {
  const results = main.querySelector("[data-add-results]");
  if (results) results.innerHTML = addResults(nutrition, diaryOptions());
}
// Searches all products for what was typed, without leaving the list.
async function searchEverywhere() {
  const state = nutrition;
  const query = state.search.trim();
  if (query.length < 2) return;
  state.found = [];
  state.foundFor = query;
  state.foundStatus = "Searching products…";
  const result = await productRequest(
    "?" + new URLSearchParams({ q: query, store: "" }),
    (error) => {
      state.foundStatus = error.message;
      state.foundFor = "";
    },
  );
  if (result) {
    state.found = result.products;
    state.foundStatus = result.products.length
      ? `${result.products.length} products`
      : "No products found. Try a shorter name.";
  }
  render();
}
async function saveFood(food, success) {
  const state = nutrition;
  let saved = null;
  await mutate("/foods", {
    body: food,
    success,
    onSuccess: () => {
      saved =
        data.foods.find((item) =>
          food.code ? item.code === food.code : item.id === food.id,
        ) ?? null;
      if (nutrition === state) state.entry = null;
    },
  });
  return saved && data ? saved : null;
}
// Products without an energy value have to be completed from the package.
async function addProduct(product) {
  if (!product) return;
  const known = data.foods.find((item) => item.code === product.code);
  if (known) return useFood(known.id);
  if (product.energy == null)
    return completeProduct(
      product,
      "The energy value is missing. Please add it from the package.",
    );
  const saved = await saveFood(product, `${product.name} saved.`);
  if (saved) useFood(saved.id);
}
function completeProduct(product, message) {
  nutrition.tab = "products";
  nutrition.entry = { ...product, message };
  render();
  const form = main.querySelector('[data-form="nutrition-food"]');
  form.scrollIntoView({ block: "center" });
  form.elements[product.name ? "energy" : "name"].focus();
}
// Requests product data while the page stays in place. Returns null after a failure.
async function productRequest(path, onError) {
  const state = nutrition;
  const binding = data;
  busy = true;
  render();
  try {
    const result = await request("/nutrition/products" + path, { binding });
    return nutrition === state ? result : null;
  } catch (error) {
    if (nutrition === state && data) onError(error);
    return null;
  } finally {
    busy = false;
  }
}
async function scanProduct() {
  const code = await scanner.open();
  if (!code || !data || busy) return;
  const known = data.foods.find((item) => item.code === code);
  if (known) return useFood(known.id);
  notice("Looking up the product…");
  let problem = "";
  const result = await productRequest("/" + code, (error) => {
    problem = error.message;
  });
  if (!data) return;
  notice("");
  if (result?.product) return addProduct(result.product);
  if (result || problem)
    completeProduct(
      { code },
      problem ||
        "This product is not in the database yet. Add it once from the package and ZWEI will recognize it next time.",
    );
  else render();
}
// Shrinks a photo on the device. Drawing it again also removes its location data.
async function photoData(file, size = 1280, quality = 0.8) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, size / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL("image/jpeg", quality);
}
// Slow mobile connections need longer for several photos.
const uploadTime = (photos) => 60000 + 12000 * Math.max(0, photos.length - 1);
// Smaller than for an estimate, because saved photos stay in the database.
const postPhoto = (file) => photoData(file, 1080, 0.75);
const unreadablePhoto = "This photo could not be opened. Try another one.";
// Adds chosen photos to an entry that is not saved yet. `wanted` tells whether it is
// still being written once the photos are ready.
async function addPhotos(input, photos, wanted) {
  const files = [...input.files].slice(0, maxPhotos - photos.length);
  const left = input.files.length - files.length;
  const { form } = input;
  // Several large photos take a moment, and none may be missing when it is sent.
  form
    .querySelectorAll("[type=submit]")
    .forEach((button) => (button.disabled = true));
  form.querySelector("[data-photo-label]").textContent = "Adding…";
  const added = [];
  let unreadable = 0;
  for (const file of files)
    await postPhoto(file)
      .then((photo) => added.push(photo))
      .catch(() => unreadable++);
  if (!wanted() || !data) return false;
  // Something else may have been changed in the meantime.
  photos.push(...added.slice(0, maxPhotos - photos.length));
  const problem = left
    ? `You can add up to ${maxPhotos} photos. ${left === 1 ? "One was" : `${left} were`} left out.`
    : !unreadable
      ? ""
      : files.length === 1
        ? unreadablePhoto
        : `${unreadable} of ${files.length} photos could not be opened.`;
  notice(problem, Boolean(problem));
  render();
  return true;
}
async function choosePostPhotos(input) {
  const { post } = nutrition;
  if (await addPhotos(input, post.photos, () => nutrition.post === post))
    main
      .querySelector('[data-form="nutrition-post"]')
      ?.scrollIntoView({ block: "nearest" });
}
async function chooseSharePhotos(input) {
  const { share } = historyOptions;
  if (
    !(await addPhotos(
      input,
      share.photos,
      () => historyOptions.share === share,
    ))
  )
    return;
  showShareProblem();
  main.querySelector("#share [type=submit]")?.focus();
}
// The open sheet covers the notice, so a problem also appears inside the sheet.
function showShareProblem() {
  const problem = main.querySelector("#share[open] [data-share-problem]");
  if (problem)
    problem.textContent = noticeNode.classList.contains("error")
      ? noticeMessage.textContent
      : "";
}
function openShare() {
  const sheet = main.querySelector("#share");
  if (!sheet || sheet.open) return;
  historyOptions.share.open = true;
  sheet.showModal();
}
// Sends one photo after the other, so a lost connection keeps those already added.
async function addWorkoutPhotos(id, files) {
  const actor = data.me.id;
  for (const [i, file] of files.entries()) {
    let photo;
    try {
      photo = await postPhoto(file);
    } catch {
      return notice(unreadablePhoto, true);
    }
    if (data?.me.id !== actor) return;
    const workout = own(data, data.workouts).find((w) => w.id === id);
    if (!workout) return;
    const last = i === files.length - 1;
    let saved = false;
    await mutate(`/workouts/${encodeURIComponent(id)}/photos`, {
      body: { photo },
      timeout: 60000,
      success: last
        ? `${files.length > 1 ? `${files.length} photos` : "Photo"} added. ${workout.shared ? `${data.pair.partner.name} can see ${files.length > 1 ? "them" : "it"}.` : files.length > 1 ? "Only you can see them." : "Only you can see it."}`
        : `Adding photo ${i + 2} of ${files.length}…`,
      onSuccess: () => (saved = true),
    });
    if (!saved) return;
  }
}
async function loadPhoto(img) {
  const id = img.dataset.photo,
    cache = photos;
  if (!cache.has(id))
    cache.set(
      id,
      request("/photos/" + encodeURIComponent(id), {
        binding: data,
        blob: true,
      }).then((blob) => URL.createObjectURL(blob)),
    );
  try {
    const url = await cache.get(id);
    if (cache === photos && img.closest(".avatar")) avatarUrls.set(id, url);
    img.src = url;
    await img.decode();
    if (img.naturalHeight > img.naturalWidth) {
      uprightPhotos.add(id);
      img.parentElement?.classList.add("upright");
    }
  } catch {
    cache.delete(id);
    // An avatar falls back to the initial, and an entry in a list to its symbol.
    if (img.closest(".avatar,.activity-thumb")) img.remove();
    else if (img.isConnected)
      img.parentElement.textContent = "The photo could not be loaded.";
  }
}
function showPhotos() {
  photoObserver?.disconnect();
  photoObserver = new IntersectionObserver(
    (entries, observer) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        loadPhoto(target);
      }
    },
    { rootMargin: "400px" },
  );
  main.querySelectorAll("img[data-photo]").forEach((img) => {
    if (uprightPhotos.has(img.dataset.photo))
      img.parentElement.classList.add("upright");
    if (avatarUrls.has(img.dataset.photo))
      img.src = avatarUrls.get(img.dataset.photo);
    else photoObserver.observe(img);
  });
}
function forgetPhotos() {
  photoObserver?.disconnect();
  for (const url of photos.values())
    url.then(URL.revokeObjectURL).catch(() => {});
  photos = new Map();
  uprightPhotos.clear();
  avatarUrls.clear();
}
async function estimateFromPhoto(file) {
  const state = nutrition,
    binding = data;
  busy = true;
  render();
  notice("Estimating your meal. This can take a minute or two…");
  let message = "",
    failed = false;
  try {
    const image = await photoData(file).catch(() => {
      throw new Error(unreadablePhoto);
    });
    const { items } = await request("/nutrition/photo", {
      method: "POST",
      body: { image },
      binding,
      timeout: 170000,
    });
    if (items.length) {
      state.estimate = items;
      // Offered when saving the meal. It can be removed there.
      state.post.photos = [await postPhoto(file)];
    } else message = "No food was recognized in this photo.";
  } catch (error) {
    message = error.message;
    failed = true;
  } finally {
    busy = false;
    if (nutrition === state && data) {
      notice(message, failed);
      render();
      if (state.estimate)
        main
          .querySelector('[data-form="nutrition-estimate"]')
          ?.closest("section")
          .scrollIntoView({ block: "start" });
    } else render();
  }
}
async function findProducts(query) {
  const state = nutrition;
  state.query = query;
  state.products = [];
  state.status = "Searching products…";
  const result = await productRequest(
    "?" + new URLSearchParams({ q: query, store: state.store }),
    (error) => (state.status = error.message),
  );
  if (result) {
    state.products = result.products;
    state.status = result.products.length
      ? `${result.products.length} products`
      : "No products found. Try a shorter name or all stores.";
  }
  render();
}
// In-memory state of a view hidden by a connection problem, bound to its account and pair.
let suspended = null;
// Current step of the first-run setup. Null starts at the first step without a value.
let setupStep = null;
// Unknown until the server has answered; only affects the sign-up form.
let registration = null;
let pendingDrafts = [];
// A form to show after the next tab change.
let focusForm = null;
let reconnectTimer = null;
let reconnectDelay = 0;
const clearView = () => {
  scanner.close();
  photoViewer.close();
  generation++;
  data = null;
  invite = null;
  importKey = null;
  historyOptions.filter = "all";
  historyOptions.week = { day: null, metric: null };
  historyOptions.editingId = null;
  historyOptions.openEntries = new Set();
  historyOptions.share = newShare();
  routes.clear();
  forgetPhotos();
  nutrition = newNutritionState();
  setupStep = null;
  suspended = null;
  pendingDrafts = [];
};
const currentDrafts = () => {
  const captured = captureDrafts(main);
  const keys = new Set(captured.map((draft) => draft.key));
  return [...captured, ...pendingDrafts.filter((x) => !keys.has(x.key))];
};
// Hides private data while the connection is unconfirmed without losing unsaved input.
function suspend({ keepDrafts = true } = {}) {
  const kept = data
    ? {
        actorId: data.me.id,
        pairId: data.pair?.id ?? null,
        partner: data.pair?.partner.name ?? null,
        drafts: keepDrafts ? currentDrafts() : [],
        history: { ...historyOptions },
        nutrition,
        setupStep,
        invite,
        importKey,
      }
    : suspended;
  clearView();
  suspended = kept;
  recovery = true;
  render();
  window.scrollTo(0, 0);
  scheduleReconnect();
}
// Restores a suspended view for the same account and pair. Returns the message to show.
function resume(next) {
  const kept = suspended;
  suspended = null;
  if (
    !kept ||
    kept.actorId !== next.me.id ||
    kept.pairId !== (next.pair?.id ?? null)
  )
    return "";
  Object.assign(historyOptions, kept.history);
  nutrition = kept.nutrition;
  setupStep = kept.setupStep;
  invite = kept.invite;
  importKey = kept.importKey;
  return restoreDrafts(kept.drafts, next);
}
function restoreDrafts(drafts, next) {
  const { saved, unsaved } = reconcileDrafts(drafts, next);
  pendingDrafts = unsaved;
  if (unsaved.length) return "Your unsaved entry is still here.";
  return saved.length ? "Your last entry was already saved." : "";
}
// Reading the dashboard is safe to repeat. Changes are only ever sent by the user.
function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  reconnectDelay = Math.min(60000, reconnectDelay ? reconnectDelay * 2 : 3000);
  reconnectTimer = setTimeout(() => {
    if (!recovery || locked || !storedActor()) return;
    if (document.hidden || navigator.onLine === false || busy)
      return scheduleReconnect();
    refresh({ quiet: true });
  }, reconnectDelay);
}
let noticeTimer = null;
function notice(message, error = false, reload = false) {
  clearTimeout(noticeTimer);
  // Confirmations disappear on their own. Errors and running work stay visible.
  if (message && !error && !message.endsWith("…"))
    noticeTimer = setTimeout(() => notice(""), 6000);
  // Unchanged text is not announced again by screen readers.
  if (noticeMessage.textContent !== message)
    noticeMessage.textContent = message;
  noticeReload.hidden = !reload;
  noticeNode.classList.toggle("error", error);
  noticeNode.hidden = !message;
}
const updateNode = document.querySelector("#update"),
  updateMessage = document.querySelector("#update-message"),
  updateNow = document.querySelector("#update-now");
let updating = false;
const updates = createUpdateWatch({
  running: runningVersion(),
  readVersion: async () => (await request("/health")).version,
  onChange(state) {
    renderUpdate();
    if (state.status !== "available") return;
    // Prepares the new offline copy before the app reloads.
    navigator.serviceWorker
      ?.getRegistration()
      .then((registration) => registration?.update())
      .catch(() => {});
  },
});
// Keeps the value of an open Profile row current without rendering the page again.
const setSummary = (el, text) => {
  el.closest(".setting").querySelector(".setting-value").textContent = text;
};
function renderUpdate() {
  const { status, dismissed } = updates.state;
  // An account link keeps its token in memory only and would be lost on reload.
  const visible = status === "available" && !dismissed && !authToken;
  if (visible && updateNode.hidden) updateMessage.textContent = updateReady;
  updateNode.hidden = !visible;
  const version = main.querySelector("[data-app-version]");
  if (!version) return;
  const focused = version.contains(document.activeElement);
  version.innerHTML = versionStatus(updates.state);
  setSummary(version, versionSummary(updates.state));
  if (focused) version.querySelector("button").focus({ preventScroll: true });
}
const hasMeal = ({ post, estimate }) =>
  Boolean(post.photos.length || post.title || post.items.length || estimate);
const hasUnsavedWork = () =>
  currentDrafts().length > 0 ||
  Boolean(suspended?.drafts.length) ||
  hasMeal(suspended?.nutrition ?? nutrition) ||
  hasShare((suspended?.history ?? historyOptions).share);
async function applyUpdate() {
  if (updating) return;
  updates.remind();
  if (busy) {
    updateMessage.textContent =
      "Your changes are still being saved. Try again in a moment.";
    return;
  }
  if (
    hasUnsavedWork() &&
    !confirm(
      "You have an unsaved entry or calculation. Update now and discard it?",
    )
  )
    return;
  updating = true;
  updateNow.disabled = true;
  updateMessage.textContent = "Updating …";
  // Reloading without a connection would only reopen the stored old version.
  if (await updates.check()) return location.reload();
  updating = false;
  updateNow.disabled = false;
  updateMessage.textContent =
    "Could not reach ZWEI. Check your internet connection and try again.";
}
updateNow.addEventListener("click", applyUpdate);
document
  .querySelector("#update-later")
  .addEventListener("click", () => updates.dismiss());
function render() {
  renderUpdate();
  const tab = safeTab(location.hash);
  const settingUp = data?.me.setupComplete === false;
  if (data) data.codeRequired = registration?.codeRequired === true;
  navNode.hidden = !data || locked || recovery || settingUp;
  context.textContent = data?.pair ? "Your team" : "Fit together";
  if (recovery) {
    main.innerHTML = connectionProblem({
      offline: navigator.onLine === false,
      draftKept:
        Boolean(suspended?.drafts.length) || hasShare(suspended?.history.share),
      canRecord:
        Boolean(storedActor()) && !recorder.active() && !trainer.active(),
    });
    return;
  }
  if (!data || locked) {
    main.innerHTML = auth(mode, locked, registration);
    return;
  }
  if (settingUp) setupStep ??= firstOpenStep(data);
  if (nutrition.tab === "recipes") nutrition.suggested ??= suggestedRecipes();
  const collection = activityRoute(location.hash);
  // Drawn maps move to the new page, so a refresh in the background never flickers.
  const maps = [...main.querySelectorAll("[data-route-map]")];
  main.innerHTML = settingUp
    ? setup(data, setupStep)
    : collection
      ? collection.id
        ? activityPage(data, collection.id, { ...historyOptions, workoutForm })
        : activityCollection(data, historyOptions.filter)
      : tab === "nutrition"
        ? nutritionView(nutrition, data.foods, diaryOptions())
        : tab === "profile"
          ? profile(
              data,
              displayPreferences,
              updates.state,
              pushState(),
              importKey,
            )
          : view[tab](data, {
              ...historyOptions,
              pushHint: pushState() === "off" && !pushDevice.hinted(),
            });
  for (const map of main.querySelectorAll("[data-route-map]"))
    map.replaceWith(
      maps.find((x) => x.dataset.routeMap === map.dataset.routeMap) ?? map,
    );
  reopenEntries();
  const waiting = data ? waitingProposals(data) : 0;
  navNode.innerHTML = nav(tab, waiting);
  if (!document.hidden) pushDevice.badge(openQuestions());
  pendingDrafts = applyDrafts(main, pendingDrafts);
  main.querySelectorAll(".calorie-form").forEach(showLimit);
  main
    .querySelectorAll("[data-schedule-preview]")
    .forEach((el) => updateSchedulePreview(el.closest("form")));
  showRoutes();
  showPhotos();
  // Bound to the input itself, because a refresh can replace the page while the photo
  // library is open, and an event of a removed input no longer reaches the page.
  for (const input of main.querySelectorAll("[data-profile-photo]"))
    input.addEventListener("change", () => {
      const [file] = input.files;
      // Choosing the same file again must be noticed.
      if (file && !busy && data)
        chooseProfilePhoto(file).finally(() => (input.value = ""));
    });
  if (historyOptions.share.open) openShare();
  if (busy)
    main.querySelectorAll("button,input,textarea,select").forEach((el) => {
      el.disabled = true;
    });
}
function updateSchedulePreview(form) {
  const preview = form?.querySelector("[data-schedule-preview]");
  if (!preview) return;
  const value = form.elements.date.value;
  const original =
    form.dataset.form === "reschedule"
      ? data?.dates.find((date) => date.id === form.elements.id.value)?.date
      : null;
  const date = value ? localInstant(value, original) : null;
  if (!date) {
    preview.textContent = value
      ? "This local time is unavailable. Choose another time."
      : "";
    return;
  }
  const times = scheduleTimes(date, data?.pair?.partner?.timeZone);
  preview.textContent = `Your device: ${times.local}${times.partner ? ` · ${data.pair.partner.name}: ${times.partner}` : ""}`;
}
// Everything that waits for an answer: dates in Plan and shared activities in Today.
const openQuestions = () =>
  data ? waitingProposals(data) + togetherRequests(data).length : 0;
// Entries a person has opened stay open when the view is rendered again.
function reopenEntries() {
  for (const details of main.querySelectorAll("details[data-entry]"))
    if (historyOptions.openEntries.has(details.dataset.entry))
      details.open = true;
}
async function showRoutes() {
  for (const map of main.querySelectorAll("[data-route-map]")) {
    const id = map.dataset.routeMap,
      seq = generation;
    if (!routes.has(id)) {
      map.classList.add("map-empty");
      map.textContent = "Loading your route …";
      try {
        const { route } = await request(
          `/workouts/${encodeURIComponent(id)}/route`,
          { binding: data },
        );
        if (seq !== generation) return;
        routes.set(id, route.map(decodeRoute));
      } catch {
        if (map.isConnected)
          map.innerHTML =
            '<div><p>The map could not be loaded.</p><button type="button" class="secondary" data-action="refresh">Try again</button></div>';
        continue;
      }
    }
    if (!map.isConnected) continue;
    if (map.classList.contains("map-empty")) {
      map.textContent = "";
      map.classList.remove("map-empty");
    }
    drawMap(map, routes.get(id), { label: "Recorded route" });
  }
}
function lock({ clearRemembered = true } = {}) {
  clearView();
  pictureEditor.close();
  reactions.close();
  if (clearRemembered) inviteKeeper.forget();
  locked = true;
  recovery = false;
  sessionBinding.lock({ clearRemembered });
  pushDevice.badge(0);
  mode = "login";
  authToken = null;
  recorder.sync(null);
  trainer.sync(null);
  render();
}
function openAccountLink() {
  const match = /^#(verify|reset)=(.*)$/.exec(location.hash);
  if (!match) return false;
  history.replaceState(
    null,
    "",
    location.pathname + location.search + "#today",
  );
  clearView();
  pictureEditor.close();
  reactions.close();
  locked = true;
  recovery = false;
  sessionBinding.lock();
  recorder.sync(null);
  trainer.sync(null);
  authToken = /^[0-9a-f]{64}$/.test(match[2]) ? match[2] : null;
  mode = authToken ? match[1] : match[1] === "verify" ? "login" : "recover";
  notice(
    authToken ? "" : "This account link is invalid. Please request a new one.",
    !authToken,
  );
  render();
  return true;
}
function normalize(d) {
  if (!d?.me || typeof d.me.id !== "string")
    throw new ApiError("Invalid account data. Please sign in again.");
  return {
    ...d,
    nutritionGoal: d.nutritionGoal ?? { energy: null, protein: null },
    caloriePlan: d.caloriePlan ?? null,
    cheatDays: Array.isArray(d.cheatDays) ? d.cheatDays : [],
    training: {
      plan: d.training?.plan ?? null,
      sessions: d.training?.sessions ?? [],
    },
    recipeTastes: Array.isArray(d.recipeTastes) ? d.recipeTastes : [],
    foodPreferences: { ...defaultPreferences, ...d.foodPreferences },
    workouts: Array.isArray(d.workouts) ? d.workouts : [],
    weights: Array.isArray(d.weights) ? d.weights : [],
    foods: Array.isArray(d.foods) ? d.foods : [],
    mealPosts: Array.isArray(d.mealPosts) ? d.mealPosts : [],
    goalResults: Array.isArray(d.goalResults) ? d.goalResults : [],
    reactions: Array.isArray(d.reactions) ? d.reactions : [],
    signIns: Array.isArray(d.signIns) ? d.signIns : [],
    routines: Array.isArray(d.routines) ? d.routines : [],
    dates: Array.isArray(d.dates) ? d.dates : [],
    meals: Array.isArray(d.meals) ? d.meals : [],
    checkins: Array.isArray(d.checkins) ? d.checkins : [],
    encouragements: Array.isArray(d.encouragements) ? d.encouragements : [],
  };
}
// The last loaded state, to leave an unchanged view untouched.
let lastSnapshot = "";
async function load({
  explicit = false,
  remember = false,
  renderView = true,
  onlyChanges = false,
} = {}) {
  const expected = explicit ? null : (data?.me.id ?? storedActor());
  const seq = generation;
  const readDashboard = () =>
    request("/dashboard", {
      binding: expected
        ? { me: { id: expected }, pair: data?.pair }
        : undefined,
    });
  let result;
  try {
    result = await readDashboard();
  } catch (err) {
    // iOS often drops the first request after the app returns from the background.
    if (err.status !== 0 || navigator.onLine === false || seq !== generation)
      throw err;
    await new Promise((resolve) => setTimeout(resolve, 800));
    if (seq !== generation) return;
    result = await readDashboard();
  }
  const next = normalize(result);
  if (seq !== generation) return;
  if (expected && expected !== next.me.id) {
    lock();
    throw new ApiError(
      "The account in this browser has changed. Please sign in again.",
      409,
    );
  }
  if (!explicit && !expected) {
    lock();
    throw new ApiError("Please confirm your account by signing in again.", 409);
  }
  if (!explicit && renderView && data && hasFormDraft()) return;
  if (explicit) {
    sessionBinding.signIn(next.me.id, remember);
    locked = false;
  }
  const message = resume(next);
  if (next.pair) {
    invite = null;
    inviteKeeper.forget();
  } else invite = inviteKeeper.read(next.me.id);
  if (!next.pair && !registration) loadRegistration();
  if (data && data.pair?.id !== next.pair?.id) {
    pendingDrafts = [];
    historyOptions.share = newShare();
  }
  data = { ...next, ...(invite ? { invite } : {}) };
  if (!own(next, next.mealPosts).some((x) => x.id === nutrition.post.editing))
    nutrition.post.editing = null;
  if (next.encouragements.some((x) => x.id === historyOptions.share.id))
    historyOptions.share = newShare();
  // The meal is stored, even if the response to saving it was lost.
  if (data.mealPosts.some((post) => post.id === nutrition.post.id)) {
    resetMeal();
    nutrition.adding = null;
  }
  // The same goes for foods that were being added.
  const stored = new Set(
    own(next, next.mealPosts).flatMap((post) => [
      post.id,
      ...post.items.map((item) => item.id),
    ]),
  );
  for (const [key, ids] of Object.entries(nutrition.pending))
    if (ids.every((id) => stored.has(id))) delete nutrition.pending[key];
  if (
    !own(next, [...next.workouts, ...next.encouragements]).some(
      (x) => x.id === historyOptions.editingId,
    )
  )
    historyOptions.editingId = null;
  recovery = false;
  recorder.sync(
    next.me.id,
    new Set(next.workouts.map((w) => w.id)),
    next.pair?.partner.name,
  );
  trainer.sync(next.me.id, new Set(next.workouts.map((w) => w.id)));
  clearTimeout(reconnectTimer);
  reconnectDelay = 0;
  const snapshot = JSON.stringify([localDay(), next, invite]);
  const changed = snapshot !== lastSnapshot;
  lastSnapshot = snapshot;
  pushDevice.sync(data).catch(() => {});
  if (renderView && (changed || !onlyChanges)) render();
  return message;
}
function fail(err, { keepDrafts = true } = {}) {
  notice(err.message || "The request could not be completed.", true);
  if (err.status === 401) lock();
  else if (!err.status || err.status >= 500) suspend({ keepDrafts });
}
// A soft refresh follows a tap on another tab. Without an answer the view stays as it
// is, and the next regular refresh finds out about a lost connection.
async function refresh({ quiet = false, soft = false } = {}) {
  if (busy || refreshInFlight || locked) return;
  refreshInFlight = true;
  try {
    const message = (await load({ onlyChanges: soft })) || "";
    if (message || !soft) notice(message);
  } catch (err) {
    if (soft && !locked && err.status !== 401) return;
    if (err.status === 401) {
      lock();
      notice("Your session has ended. Please sign in again.");
    } else if (locked) notice(err.message, true);
    else if (quiet) suspend();
    else fail(err);
  } finally {
    refreshInFlight = false;
  }
}
async function mutate(
  path,
  {
    method = "POST",
    body = {},
    success = "Saved.",
    quiet = false,
    // Shows nothing while saving, because the result is already visible.
    silent = false,
    onSuccess,
    timeout,
  } = {},
) {
  if (!data || busy || locked || recovery) return;
  const binding = data;
  generation++;
  busy = true;
  if (!silent) notice("Saving your changes…");
  const controls = main.querySelectorAll(
    "button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)",
  );
  controls.forEach((el) => {
    el.disabled = true;
  });
  let saved = false;
  let keepForms = false;
  try {
    const result = await request(path, { method, body, binding, timeout });
    saved = true;
    if (path === "/pair/invite")
      inviteKeeper.keep(
        binding.me.id,
        result.invite ?? { code: result.code, expiresAt: result.expiresAt },
      );
    if (path === "/import-token") importKey = result.token ?? null;
    if (path === "/account/delete") {
      recorder.forget();
      trainer.forget();
      pushDevice.forget();
      lock();
      notice("Account deleted.");
      return;
    }
    await load({ renderView: false });
    onSuccess?.();
    const message = typeof success === "function" ? success(result) : success;
    notice(quiet || silent ? "" : message);
  } catch (err) {
    if (saved && !locked && err.status !== 401) {
      suspend({ keepDrafts: false });
      notice(
        `${typeof success === "string" ? success : "Saved."} The updated view could not be loaded yet.`,
        true,
      );
    } else if (err.status === 409 && !locked) await showLatest(err);
    else {
      fail(err);
      keepForms = Boolean(
        data && controls.length && main.contains(controls[0]),
      );
    }
  } finally {
    busy = false;
    if (keepForms) controls.forEach((el) => (el.disabled = false));
    else render();
  }
}
// A conflict means the displayed state is outdated: load the latest and keep the input.
async function showLatest(conflict) {
  const drafts = currentDrafts();
  const pairId = data.pair?.id;
  try {
    await load({ renderView: false });
    const message = data.pair?.id === pairId ? restoreDrafts(drafts, data) : "";
    notice(
      `${conflict.message} ${pendingDrafts.length ? "" : message}`.trim(),
      true,
    );
  } catch (err) {
    fail(err);
  }
}
async function loadRegistration() {
  try {
    const status = await request("/health");
    registration = {
      open: status.registrationEnabled === true,
      codeRequired: status.registrationCodeRequired === true,
    };
  } catch {
    return;
  }
  if (mode !== "signup" || busy || (data && !locked)) return;
  const typed = captureDrafts(main);
  const passwords = main.querySelector('input[type="password"]')?.value;
  if (passwords) return;
  const focused = document.activeElement?.name;
  render();
  applyDrafts(main, typed);
  if (focused) main.querySelector(`[name="${focused}"]`)?.focus();
}
function showSetupStep() {
  main.querySelector("#setup-title")?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
// Saves one setup step. The next step appears only once the server has confirmed it.
async function saveSetupStep(path, body) {
  const step = setupStep;
  if (path)
    await mutate(path, { body, quiet: true, onSuccess: () => setupStep++ });
  else {
    setupStep++;
    render();
  }
  if (data && setupStep !== step) showSetupStep();
}
// The distance of an activity form in whole metres, or null.
const distance = ({ km }) => (km ? Math.round(Number(km) * 1000) : null);
const fields = (el) => Object.fromEntries(new FormData(el));
main.addEventListener("submit", async (event) => {
  const el = event.target.closest("form[data-form]");
  if (!el) return;
  event.preventDefault();
  if (busy) return;
  const v = fields(el);
  const type = el.dataset.form;
  const { submitter } = event;
  if (type === "food-search" && data) return searchEverywhere();
  if (type === "nutrition-food-add" && data)
    return addOffered(v.id, Number(v.grams));
  if (type === "nutrition-item" && data)
    return mutate("/diary/" + v.id, {
      body: { grams: Number(v.grams) },
      success: "Amount saved.",
      onSuccess: () => (nutrition.open = null),
    });
  if (type === "nutrition-save-meal" && data) {
    const meal = namedMeal(v.id);
    if (!meal) return;
    return mutate("/saved-meals", {
      body: {
        id: submissionId(el),
        title: v.title,
        slot: meal.slot ?? nutrition.adding,
        ...mealBody(meal),
      },
      success: `${v.title.trim()} saved. You find it behind every plus.`,
      onSuccess: () => (nutrition.naming = nutrition.open = null),
    });
  }
  if (
    ["nutrition-saved-meal", "nutrition-planned-meal"].includes(type) &&
    data
  ) {
    const saved = type === "nutrition-saved-meal";
    const { savedMeals, plans } = diaryOptions();
    const meal = (saved ? savedMeals : plans).find((x) => x.id === v.id);
    if (!meal) return;
    const content = changedContent(meal, v);
    if (!content)
      return notice("Keep at least one food, or delete the whole meal.", true);
    return mutate(`/${saved ? "saved-meals" : "meal-plan"}/${meal.id}`, {
      body: { ...content, ...(saved && { title: v.title }) },
      success: saved ? "Meal updated." : "Plan updated.",
      onSuccess: () => (nutrition.editing = nutrition.open = null),
    });
  }
  if (type === "nutrition-plan-recipe" && data) {
    const recipe = recipeById.get(v.id);
    return recipe && planMeal(`recipe:${v.id}`, recipe, v);
  }
  if (type === "nutrition-estimate" && data) {
    try {
      const rows = reviewedIngredients(v, nutrition.estimate);
      nutrition.estimate = null;
      if (!rows.length) resetMeal();
      else {
        nutrition.post.items = rows;
        nutrition.post.title ||= slots[nutrition.adding];
      }
      notice(rows.length ? "" : "Nothing was added.");
      render();
      main
        .querySelector('[data-form="nutrition-post"]')
        ?.closest(".card")
        .scrollIntoView({ block: "start" });
    } catch (error) {
      notice(error.message, true);
    }
    return;
  }
  if (type === "nutrition-search" && data) {
    nutrition.store = v.store;
    return findProducts(v.query);
  }
  if (type === "nutrition-post" && data) {
    const { post } = nutrition;
    const optional = (value) => (value ? Number(value) : null);
    const shared = submitter?.value === "share";
    const { editing } = post;
    if (!editing && isPlanning(nutrition)) {
      const values = ["energy", "protein", "carbs", "fat"].map((key) => [
        key,
        optional(v[key]),
      ]);
      if (!post.items.length && v.energy === "")
        return notice("Enter the energy to plan this meal.", true);
      const meal = {
        ...Object.fromEntries(values),
        title: v.title,
        items: post.items,
      };
      const key = `meal:${post.id}`;
      const planned = await planMeal(key, meal, { slot: nutrition.adding });
      if (planned && data) {
        resetMeal();
        render();
      }
      return;
    }
    const date = editing ? v.date : openDay();
    let saved = false;
    await mutate("/meal-posts" + (editing ? "/" + editing : ""), {
      body: {
        ...(editing ? {} : { id: submissionId(el), shared }),
        title: v.title,
        date,
        slot: editing ? v.slot : nutrition.adding,
        photos: post.photos,
        valuesShared: data.pair
          ? v.valuesShared === "on"
          : (post.valuesShared ?? true),
        ...(hasValues(post.items)
          ? mealNutrition(post.items)
          : {
              energy: optional(v.energy),
              protein: optional(v.protein),
              carbs: optional(v.carbs),
              fat: optional(v.fat),
            }),
        items: post.items,
      },
      timeout: uploadTime(post.photos),
      onSuccess: () => {
        if (editing) resetMeal();
        setDay(date);
        showAdding(null);
        saved = true;
      },
      success: editing
        ? "Meal updated."
        : shared
          ? `Shared with ${data.pair.partner.name}.`
          : "Meal saved for you.",
    });
    if (saved && data) window.scrollTo(0, 0);
    return;
  }
  if (type === "nutrition-goal" && data)
    return mutate("/nutrition-goal", {
      body: {
        energy: v.energy ? Number(v.energy) : null,
        protein: v.protein ? Number(v.protein) : null,
        carbs: v.carbs ? Number(v.carbs) : null,
        fat: v.fat ? Number(v.fat) : null,
      },
      success: Object.values(v).some(Boolean)
        ? "Daily goal saved."
        : "Goal removed.",
    });
  if (/^food-(preferences|likes|dislikes)$/.test(type) && data) {
    let saved = false;
    // A food moves to the list it was chosen in last.
    const { likes, dislikes } = data.foodPreferences;
    const checked = (names, prefix) =>
      [...names].filter((name) => v[`${prefix}-${name}`]);
    const without = (names, others) =>
      names.filter((name) => !others.includes(name));
    const changes = {
      "food-likes": () => {
        const chosen = checked(likableFoods, "like");
        const added = without(chosen, likes);
        return { likes: chosen, dislikes: without(dislikes, added) };
      },
      "food-dislikes": () => {
        const chosen = checked(dislikableFoods, "dislike");
        return { likes: without(likes, chosen), dislikes: chosen };
      },
      "food-preferences": () => ({
        diet: v.diet,
        avoid: Object.keys(exclusions).filter((x) => v[`avoid-${x}`]),
      }),
    };
    await mutate("/food-preferences", {
      body: { ...data.foodPreferences, ...changes[type]() },
      success: "Saved. Your suggestions follow this now.",
      onSuccess: () => {
        nutrition.suggested = null;
        saved = true;
      },
    });
    // The form closes, which would leave the page far below the new suggestions.
    if (saved && data)
      main
        .querySelector('[data-section="For you"]')
        ?.scrollIntoView({ block: "start" });
    return;
  }
  if (type === "nutrition-food" && data) {
    const optional = (value) => (value === "" ? null : Number(value));
    const saved = await saveFood(
      {
        id: submissionId(el),
        code: v.code.trim() || null,
        name: v.name,
        brand: v.brand,
        energy: Number(v.energy),
        protein: optional(v.protein),
        carbs: optional(v.carbs),
        sugar: optional(v.sugar),
        fat: optional(v.fat),
        saturated: optional(v.saturated),
        salt: optional(v.salt),
        serving: optional(v.serving),
      },
      "Product saved.",
    );
    // Whoever came from adding food goes on with the new product.
    if (saved && nutrition.adding) return useFood(saved.id);
    if (saved) main.querySelector("h1")?.focus({ preventScroll: true });
    return;
  }
  if (
    ["login", "register", "recover", "verify-email", "reset-password"].includes(
      type,
    )
  ) {
    busy = true;
    const typed = captureDrafts(main);
    let failed = false;
    notice("Working…");
    el.querySelectorAll("button,input").forEach((x) => {
      x.disabled = true;
    });
    try {
      if (type === "reset-password" && v.password !== v.passwordConfirmation)
        throw new ApiError("The passwords do not match.", 400);
      const linkForm = type === "verify-email" || type === "reset-password";
      if (linkForm && !authToken)
        throw new ApiError("Please reopen your account link.", 400);
      const { remember, ...credentials } = v;
      const result = await request("/" + type, {
        method: "POST",
        body: linkForm ? { ...credentials, token: authToken } : credentials,
      });
      if (type === "login" && !result.verificationRequired) {
        await load({ explicit: true, remember: remember === "on" });
        location.hash = "#today";
        notice(data?.me.setupComplete === false ? "" : "Welcome back.");
      } else {
        clearView();
        locked = true;
        recovery = false;
        sessionBinding.lock();
        authToken = null;
        if (type === "recover") mode = "recover-sent";
        else if (type === "verify-email" || type === "reset-password") {
          mode = "login";
          notice(
            type === "verify-email"
              ? "Email verified. You can now sign in."
              : "Password changed. Sign in with your new password.",
          );
        } else mode = "check-email";
      }
    } catch (err) {
      failed = true;
      if (err.status === 0) {
        notice(
          authToken
            ? "Connection interrupted. Reopen the original email link and try again. Your request was not repeated automatically."
            : err.message,
          true,
          !authToken,
        );
      } else notice(err.message, true);
    } finally {
      busy = false;
      render();
      if (failed) {
        applyDrafts(main, typed);
        main.querySelector('input[type="password"]')?.focus();
      }
    }
    return;
  }
  switch (type) {
    case "workout": {
      const id = submissionId(el);
      const together = v.together === "on";
      return mutate("/workouts", {
        body: {
          id,
          kind: v.kind,
          minutes: Number(v.minutes),
          date: v.date,
          kcal: v.kcal ? Number(v.kcal) : null,
          meters: distance(v),
          note: v.note,
          shared: v.shared === "on" || together,
          together,
        },
        success: savedMessage(id),
      });
    }
    case "workout-edit": {
      const workout = data.workouts.find(
        (w) => w.id === historyOptions.editingId && w.ownerId === data.me.id,
      );
      if (!workout) return;
      return mutate("/workouts/" + encodeURIComponent(workout.id), {
        body: {
          kind: v.kind,
          minutes: Number(v.minutes),
          date: v.date,
          kcal: v.kcal ? Number(v.kcal) : null,
          note: v.note,
          ...(workout.hasRoute ? {} : { meters: distance(v) }),
          expected: {
            kcal: workout.kcalEstimated ? null : workout.kcal,
            kind: workout.kind,
            minutes: workout.minutes,
            date: workout.date,
            note: workout.note ?? null,
            shared: Boolean(workout.shared),
          },
        },
        success: "Activity updated.",
        onSuccess: () => (historyOptions.editingId = null),
      });
    }
    case "message-edit":
      return mutate("/encouragements/" + encodeURIComponent(v.id), {
        body: { text: v.text.trim() },
        success: "Message updated.",
        onSuccess: () => (historyOptions.editingId = null),
      });
    case "setup-goal": {
      const minutes = v.minutes ? Number(v.minutes) : null;
      const current = data.me.personalGoalMinutes ?? null;
      return saveSetupStep(minutes === current ? null : "/personal-goal", {
        minutes,
        date: localDay(),
        shared: Boolean(data.me.personalGoalShared),
        expected: {
          minutes: current,
          shared: Boolean(data.me.personalGoalShared),
        },
      });
    }
    case "setup-weight": {
      const kg = v.kg ? Number(v.kg) : null;
      const goalKg = v.goalKg ? Number(v.goalKg) : null;
      const unchanged =
        kg === null && goalKg === (data.me.weightGoalKg ?? null);
      return saveSetupStep(unchanged ? null : "/setup/weight", {
        kg,
        goalKg,
        date: localDay(),
      });
    }
    case "setup-calories":
      return saveSetupStep("/calorie-plan", {
        ...enteredPlan(v),
        date: localDay(),
      });
    case "calorie-plan":
      return mutate("/calorie-plan", {
        body: { ...enteredPlan(v), date: localDay() },
        success: "Daily goal saved.",
      });
    case "setup-time-zone": {
      const timeZone = v.timeZone.trim() || null;
      return saveSetupStep(
        timeZone === data.me.timeZone ? null : "/profile/time-zone",
        {
          timeZone,
          shared: Boolean(timeZone && data.me.timeZoneShared),
        },
      );
    }
    case "training-plan":
      return mutate("/training-plan", {
        body: { ...enteredTraining(v), date: localDay() },
        success: "Your training plan is ready.",
      });
    case "weight":
      return mutate("/weights", {
        body: { id: submissionId(el), kg: Number(v.kg), date: v.date },
        success: "Private weight entry saved.",
      });
    case "profile":
      return mutate("/profile", {
        body: { name: v.name },
        success: "Display name saved.",
      });
    case "time-zone":
      return mutate("/profile/time-zone", {
        body: {
          timeZone: v.timeZone.trim() || null,
          shared: v.shared === "on",
        },
        success: "Planning time zone saved.",
      });
    case "display-preferences": {
      displayPreferences = {
        largeText: v.largeText === "on",
        highContrast: v.highContrast === "on",
      };
      applyDisplayPreferences();
      let saved = true;
      try {
        localStorage.setItem(displayKey, JSON.stringify(displayPreferences));
      } catch {
        saved = false;
      }
      for (const control of el.querySelectorAll('input[type="checkbox"]'))
        control.defaultChecked = control.checked;
      setSummary(el, displaySummary(displayPreferences));
      notice(
        saved
          ? "Display preferences saved on this device."
          : "Display preferences applied for this session.",
      );
      return;
    }
    case "weight-goal":
      return mutate("/weight-goal", {
        body: { kg: v.kg ? Number(v.kg) : null },
        success: v.kg ? "Private weight goal saved." : "Weight goal removed.",
      });
    case "account-delete":
      if (
        confirm("Permanently delete your account and all your personal data?")
      )
        return mutate("/account/delete", {
          body: { password: v.password },
        });
      return;
    case "join":
      return mutate("/pair/join", {
        body: { code: v.code.trim() },
        success: "You are now paired!",
      });
    case "goal":
      return mutate("/pair/goal", {
        body: {
          reunionDate: v.reunionDate || null,
          goalDays: v.goalDays ? Number(v.goalDays) : null,
        },
      });
    case "personal-goal":
      return mutate("/personal-goal", {
        body: {
          minutes: v.minutes ? Number(v.minutes) : null,
          date: localDay(),
          shared: v.shared === "on",
          resultShared: v.resultShared === "on",
          expected: {
            minutes: data.me.personalGoalMinutes ?? null,
            shared: Boolean(data.me.personalGoalShared),
          },
        },
        success: v.minutes ? "Personal goal saved." : "Personal goal removed.",
      });
    case "push-preferences":
      return mutate("/push/preferences", {
        body: {
          posts: v.posts === "on",
          messages: v.messages === "on",
          plans: v.plans === "on",
        },
        success: "Notification choices saved.",
      });
    case "reply": {
      const [postType, postId] = v.id.split("|");
      return mutate("/reactions", {
        body: {
          id: submissionId(el),
          kind: "reply",
          postType,
          postId,
          text: v.text,
        },
        success: "Reply sent.",
        onSuccess: () => historyOptions.openEntries.delete("reply:" + v.id),
      });
    }
    case "date-workout": {
      const event = data.dates.find((x) => x.id === v.id);
      if (!event) return;
      const shared = submitter?.value === "share";
      return mutate("/workouts", {
        body: {
          id: submissionId(el),
          kind: v.kind,
          minutes: Number(v.minutes),
          date: localDay(
            new Date(Math.min(Date.now(), Date.parse(event.date))),
          ),
          shared,
          dateId: event.id,
        },
        success: shared
          ? `Activity saved and shared with ${data.pair.partner.name}.`
          : "Activity saved. Only you can see it.",
      });
    }
    case "moment": {
      const { photos } = historyOptions.share;
      const count = photos.length;
      await mutate("/encouragements", {
        body: {
          id: submissionId(el),
          text: v.text.trim(),
          ...(count ? { photos } : {}),
        },
        timeout: count ? uploadTime(photos) : undefined,
        success:
          count > 1
            ? `${count} photos shared.`
            : count
              ? "Photo shared."
              : "Message sent.",
      });
      return showShareProblem();
    }
    case "reschedule": {
      const event = data.dates.find((x) => x.id === v.id);
      if (!event) return;
      const date = localInstant(v.date, event.date);
      if (!date)
        return notice("Please select a valid local date and time.", true);
      return mutate("/dates/" + encodeURIComponent(event.id), {
        body: {
          action: "reschedule",
          expectedDate: event.date,
          expectedRevision: event.scheduleRevision,
          date,
          minutes: Number(v.minutes),
        },
        success: "Updated date proposed.",
      });
    }
    case "sport-date": {
      const date = localInstant(v.date);
      if (!date)
        return notice("Please select a valid local date and time.", true);
      return mutate("/dates", {
        body: {
          id: submissionId(el),
          title: v.title,
          date,
          minutes: Number(v.minutes),
          repeats: weeklyRepeats(date, Number(v.weeks)),
        },
        success:
          Number(v.weeks) > 1
            ? `${v.weeks} weekly dates proposed.`
            : "Workout date proposed.",
      });
    }
    case "meal": {
      const startsAt = v.time ? localInstant(`${v.date}T${v.time}`) : null;
      if (v.time && !startsAt)
        return notice("Please select a valid local date and time.", true);
      return mutate("/meals", {
        body: {
          id: submissionId(el),
          title: v.title,
          date: v.date,
          notes: v.notes,
          startsAt,
        },
        success: "Cooking date proposed.",
      });
    }
  }
});
main.addEventListener("click", async (event) => {
  const target = event.target.closest("button[data-action]");
  if (!target || busy) return;
  const action = target.dataset.action,
    id = target.dataset.id;
  if (action === "photo-open" && data) {
    const photos = JSON.parse(target.closest("[data-album]").dataset.album);
    return reactions.afterTap(event, () => {
      if (data) photoViewer.open(photos, Number(id));
    });
  }
  if (action.startsWith("nutrition-") && data) {
    if (action === "nutrition-discard") {
      nutrition.estimate = null;
      resetMeal();
    }
    if (action === "nutrition-tab") {
      nutrition.tab = id;
      nutrition.adding = null;
      nutrition.open = null;
      nutrition.entry = null;
      nutrition.suggested = null;
      nutrition.recipesShown = newNutritionState().recipesShown;
      render();
      main.querySelector(`.tabs [data-id="${id}"]`)?.focus();
      return;
    }
    if (action === "nutrition-recipe") {
      const entry = `idea:${id}`;
      nutrition.tab = "recipes";
      nutrition.recipeKind = "all";
      nutrition.recipesShown = newNutritionState().recipesShown;
      nutrition.suggested = [
        id,
        ...suggestedRecipes().filter((other) => other !== id),
      ];
      historyOptions.openEntries.add(entry);
      render();
      const details = main.querySelector(`[data-entry="${CSS.escape(entry)}"]`);
      details?.scrollIntoView({ block: "start" });
      details?.querySelector("summary").focus({ preventScroll: true });
      return;
    }
    if (action === "nutrition-pace") {
      const keep = id === "keep";
      const { caloriePlan, weights } = data;
      return mutate(keep ? "/calorie-plan/keep" : "/calorie-plan", {
        body: keep
          ? { date: localDay() }
          : {
              ...caloriePlan,
              pace: Number(id),
              kg: weights[0].kg,
              date: localDay(),
            },
        success: keep ? "Your goal stays as it is." : "Your new goal is set.",
      });
    }
    if (action === "nutrition-check") {
      // Worked out again from the same data as the card that shows the choice.
      const option = weightCheck(diaryOptions())?.options?.find(
        (option) => option.id === id,
      );
      if (!option) return;
      const { limit, minutes } = option;
      const adjust = limit !== undefined;
      return mutate("/calorie-plan/check", {
        body: {
          date: localDay(),
          choice: adjust ? "adjust" : id,
          ...(adjust && {
            limit,
            minutes,
            expected: {
              limit: data.caloriePlan.limit,
              minutes: data.me.personalGoalMinutes ?? null,
            },
          }),
        },
        success: adjust
          ? "Your new goal is set."
          : id === "log"
            ? "ZWEI looks at it again in two weeks."
            : "Your goal stays as it is.",
      });
    }
    if (action === "nutrition-day") {
      setDay(id);
      nutrition.open = null;
      const label = target.getAttribute("aria-label");
      const step = target.matches(".day-step");
      render();
      Array.from(main.querySelectorAll(step ? ".day-step" : ".day-week button"))
        .find((el) =>
          step ? el.getAttribute("aria-label") === label : el.dataset.id === id,
        )
        ?.focus({ preventScroll: true });
      return;
    }
    if (action === "nutrition-cheat") {
      const active = id === "use";
      await mutate("/cheat-day", {
        body: { date: localDay(), active },
        success: active
          ? "Enjoy your cheat day!"
          : "Cheat day saved for later.",
      });
      main
        .querySelector('[data-action="nutrition-cheat"]')
        ?.focus({ preventScroll: true });
      return;
    }
    if (action === "nutrition-add") {
      showAdding(id);
      render();
      window.scrollTo(0, 0);
      main.querySelector("h1")?.focus({ preventScroll: true });
      return;
    }
    if (action === "nutrition-mode") {
      nutrition.planning = id === "planned";
      nutrition.open = null;
      render();
      main
        .querySelector(`[data-action="nutrition-mode"][data-id="${id}"]`)
        ?.focus({ preventScroll: true });
      return;
    }
    if (action === "nutrition-more-meals") {
      nutrition.moreMeals = true;
      return showResults();
    }
    if (action === "nutrition-name" || action === "nutrition-meal-edit") {
      const field = action === "nutrition-name" ? "naming" : "editing";
      nutrition[field] = id || null;
      render();
      main
        .querySelector(
          field === "naming"
            ? ".name-meal [name=title]"
            : ".meal-content [name=title]",
        )
        ?.focus();
      return;
    }
    if (action === "nutrition-meal-delete") {
      const meal = data.savedMeals.find((x) => x.id === id);
      if (
        !meal ||
        !confirm(
          `Delete ${meal.title} from your meals? What you have eaten stays in your diary.`,
        )
      )
        return;
      return mutate("/saved-meals/" + encodeURIComponent(id), {
        method: "DELETE",
        success: "Saved meal deleted.",
        onSuccess: () => (nutrition.open = null),
      });
    }
    if (action === "nutrition-eaten")
      return mutate("/meal-plan/eaten", {
        body: {
          ids: id.split(","),
          valuesShared: lastValuesShared(ownMeals()),
        },
        success: "Eaten and added to your day.",
        onSuccess: () => (nutrition.open = null),
      });
    if (action === "nutrition-plan-remove")
      return mutate("/meal-plan/" + encodeURIComponent(id), {
        method: "DELETE",
        success: "Removed from your plan.",
        onSuccess: () => (nutrition.open = null),
      });
    if (action === "nutrition-plan-snack") {
      const idea = snackIdeas(diaryOptions(), openDay()).find(
        ({ key }) => key === id,
      );
      return idea && planMeal(id, idea, { slot: "snack" });
    }
    if (action === "nutrition-done") {
      if (
        hasMeal(nutrition) &&
        !confirm("Discard the meal you have started? It is not saved yet.")
      )
        return;
      resetMeal();
      return closeAdding();
    }
    if (action === "nutrition-list") {
      nutrition.list = id;
      nutrition.open = nutrition.picked = null;
      showResults();
      main
        .querySelector(`[data-action="nutrition-list"][data-id="${id}"]`)
        ?.focus({ preventScroll: true });
      return;
    }
    if (action === "nutrition-food" || action === "nutrition-item") {
      nutrition.open = nutrition.open === id ? null : id;
      nutrition.naming = nutrition.editing = null;
      if (action === "nutrition-food") showResults();
      else render();
      const again = Array.from(main.querySelectorAll(".food-open")).find(
        (el) => el.dataset.id === id,
      );
      again?.focus({ preventScroll: true });
      again?.closest("li").scrollIntoView({ block: "nearest" });
      return;
    }
    if (action === "nutrition-quick-add") return addOffered(id);
    if (action === "nutrition-complete")
      return completeProduct(
        nutrition.found[Number(id.slice(7))],
        "The energy value is missing. Please add it from the package.",
      );
    if (action === "nutrition-search-all") return searchEverywhere();
    if (action === "nutrition-item-remove")
      return mutate("/diary/" + id, {
        method: "DELETE",
        success: "Food removed.",
        onSuccess: () => (nutrition.open = null),
      });
    if (action === "nutrition-photo-remove")
      nutrition.post.photos.splice(Number(id), 1);
    if (action === "nutrition-cancel") {
      const { editing } = nutrition.post;
      resetMeal();
      if (editing) return closeAdding();
    }
    if (action === "nutrition-edit") {
      const post = ownMeals().find((x) => x.id === id);
      if (
        !post ||
        (hasMeal(nutrition) &&
          !confirm("Replace the meal you have started? It is not saved yet."))
      )
        return;
      showAdding(null);
      nutrition.estimate = null;
      nutrition.post = mealFrom(post);
      setDay(post.date);
      notice("");
      // From Today, the meal opens where it was made.
      if (safeTab(location.hash) !== "nutrition") {
        location.hash = "#nutrition";
        return;
      }
      render();
      window.scrollTo(0, 0);
      main.querySelector("h1")?.focus({ preventScroll: true });
      return;
    }
    if (action === "nutrition-again") {
      const post = ownMeals().find((x) => x.id === id);
      if (!post) return;
      nutrition.date = null;
      return showDish(await logDish({ ...post, key: `dish:${id}` }, slotAt()));
    }
    if (action === "nutrition-kind") {
      nutrition.recipeKind = id;
      nutrition.recipesShown = newNutritionState().recipesShown;
      render();
      main
        .querySelector(`[data-action="nutrition-kind"][data-id="${id}"]`)
        ?.focus({ preventScroll: true });
      return;
    }
    if (action === "nutrition-more") {
      const next = nutrition.recipesShown;
      nutrition.recipesShown += newNutritionState().recipesShown;
      render();
      main
        .querySelectorAll('[data-section="For you"] .entry > summary')
        [next]?.focus({ preventScroll: true });
      return;
    }
    const rating = {
      "nutrition-like": target.getAttribute("aria-pressed") !== "true" || null,
      "nutrition-hide": false,
      "nutrition-unhide": null,
    };
    if (Object.hasOwn(rating, action)) {
      const liked = rating[action];
      return mutate("/recipe-tastes", {
        body: { id, liked },
        success: liked
          ? "Saved. You will see more like this."
          : liked === false
            ? "Hidden. You can rule out an ingredient under “Ingredients you don’t like”."
            : "Rating removed.",
      });
    }
    if (action === "nutrition-cooked") {
      const recipe = recipeById.get(id);
      if (!recipe) return;
      nutrition.date = null;
      return showDish(
        await logDish({ ...recipe, key: `recipe:${id}` }, recipeSlot(recipe)),
      );
    }
    if (action === "nutrition-share" || action === "nutrition-private") {
      const shared = action === "nutrition-share";
      return mutate("/meal-posts/" + encodeURIComponent(id), {
        body: { shared },
        success: shared
          ? `Shared with ${data.pair.partner.name}.`
          : "Only you can see this meal now.",
      });
    }
    if (action === "nutrition-delete") {
      if (!confirm("Delete this meal and its photos?")) return;
      return mutate("/meal-posts/" + encodeURIComponent(id), {
        method: "DELETE",
        success: "Meal deleted.",
      });
    }
    if (action === "nutrition-scan") return scanProduct();
    if (action === "nutrition-use") return useFood(id);
    if (action === "nutrition-suggest") return findProducts(id);
    if (action === "nutrition-product")
      return addProduct(nutrition.products[Number(id)]);
    if (action === "nutrition-forget") {
      const food = data.foods.find((item) => item.id === id);
      if (!food || !confirm(`Remove ${food.name} from your products?`)) return;
      return mutate("/foods/" + encodeURIComponent(id), {
        method: "DELETE",
        success: "Product removed.",
      });
    }
    render();
    return;
  }
  if (["login-mode", "signup-mode", "recover-mode"].includes(action)) {
    mode = action.split("-")[0];
    if (mode === "signup") loadRegistration();
    authToken = null;
    notice("");
    render();
    return;
  }
  if (action === "refresh") return refresh();
  if (action === "update-app") return applyUpdate();
  if (action === "update-check") {
    updates.state.status = "checking";
    renderUpdate();
    await updates.check();
    return;
  }
  if (action === "lock") {
    lock();
    notice("View locked locally. You can sign in again.");
    return;
  }
  if (action === "logout") {
    recorder.forget();
    trainer.forget();
    const binding = data;
    busy = true;
    pushDevice.forget();
    lock();
    main.querySelectorAll("button,input").forEach((x) => {
      x.disabled = true;
    });
    try {
      await request("/logout", { method: "POST", body: {}, binding });
      notice("Signed out.");
    } catch (err) {
      notice("View locked. Server sign-out could not be confirmed.", true);
    } finally {
      busy = false;
      render();
    }
    return;
  }
  if (action === "start-recording" && (data || (recovery && storedActor())))
    return recorder.start({
      actorId: data?.me.id ?? storedActor(),
      kind: main.querySelector("[data-record-kind]:checked").value,
      partner: data?.pair?.partner.name ?? suspended?.partner ?? null,
    });
  if (!data) return;
  if (action === "training-start") {
    if (!data.training.plan || recorder.active()) return;
    return trainer.start({
      actorId: data.me.id,
      partner: data.pair?.partner.name ?? null,
      plan: data.training.plan,
      sessions: data.training.sessions,
      planned: plannedWorkout(data),
      // Set when the workout belongs to a date with the partner.
      dateId: id,
    });
  }
  if (action === "training-exclude" || action === "training-include")
    return excludeExercises([id], action === "training-exclude");
  if (action === "training-place") {
    const { started, ...settings } = data.training.plan;
    if (settings.place === id) return;
    return mutate("/training-plan", {
      body: { ...settings, place: id, date: localDay() },
      success: `Your plan is now for ${id === "gym" ? "the gym" : "home"}.`,
    });
  }
  if (action === "training-continue") {
    const { started, ...settings } = data.training.plan;
    return mutate("/training-plan", {
      body: { ...settings, restart: true, date: localDay() },
      success: "Six new weeks. Have fun!",
    });
  }
  if (
    action === "training-delete" &&
    confirm("Delete your training plan? Your finished workouts stay.")
  )
    return mutate("/training-plan", {
      method: "DELETE",
      success: "Training plan deleted.",
    });
  if (action === "react") {
    const { left, top } = target.getBoundingClientRect();
    return reactions.open(id, { x: left, y: top });
  }
  if (action === "remove-reply" && confirm("Delete this reply?"))
    return mutate("/reactions/" + encodeURIComponent(id), {
      method: "DELETE",
      success: "Reply deleted.",
    });
  if (action === "cook-together") {
    const post = data.mealPosts.find((x) => x.id === id);
    if (!post) return;
    // Opens the form in Plan with everything the meal already tells.
    pendingDrafts = [
      ...pendingDrafts.filter((draft) => draft.key !== "meal"),
      {
        key: "meal",
        values: {
          title: post.title,
          notes: (post.items ?? [])
            .map((item) =>
              item.grams ? `${item.grams} g ${item.name}` : item.name,
            )
            .join("\n")
            .slice(0, 1000),
        },
      },
    ];
    focusForm = "meal";
    location.hash = "#plan";
    return;
  }
  if (action === "push-hint-hide") {
    pushDevice.hideHint();
    render();
    return;
  }
  if (action === "push-on" || action === "push-off") {
    const binding = data;
    // Asks for permission at once, because iPhones only allow this after a tap.
    const change =
      action === "push-on"
        ? pushDevice.enable(binding)
        : pushDevice.disable(binding);
    busy = true;
    let message, failed;
    try {
      const done = await change;
      if (action === "push-off") pushDevice.hideHint();
      message =
        action === "push-off"
          ? "Notifications are off on this device."
          : done
            ? "Notifications are on for this device."
            : "Notifications were not allowed. You can change this in your device settings.";
      failed = done === false;
    } catch (error) {
      message =
        error instanceof ApiError
          ? error.message
          : "Notifications could not be changed on this device. Try again later.";
      failed = true;
    } finally {
      busy = false;
    }
    if (!data) return;
    notice(message, failed);
    render();
    return;
  }
  if (action === "share-time-zone")
    return mutate("/profile/time-zone", {
      body: { timeZone: data.me.timeZone ?? deviceTimeZone(), shared: true },
      success: `Time zone shared with ${data.pair.partner.name}.`,
    });
  if (action === "date-start") {
    const event = data.dates.find((x) => x.id === id);
    if (!event) return;
    return recorder.start({
      actorId: data.me.id,
      kind: dateKind(data, event),
      partner: data.pair?.partner.name ?? null,
      dateId: event.id,
    });
  }
  if (action === "chatgpt-disconnect") {
    if (
      !confirm("Disconnect ChatGPT? You need a computer to connect it again.")
    )
      return;
    return mutate("/chatgpt/disconnect", {
      success: ({ confirmed }) =>
        confirmed
          ? "ChatGPT is disconnected."
          : "Removed from ZWEI. OpenAI did not confirm it, so please also disconnect ZWEI in your ChatGPT settings.",
    });
  }
  if (action === "setup-next" || action === "setup-back") {
    setupStep = Math.min(
      setupSteps - 1,
      Math.max(0, setupStep + (action === "setup-next" ? 1 : -1)),
    );
    notice("");
    render();
    showSetupStep();
    return;
  }
  if (action === "finish-setup" || action === "show-setup") {
    const finished = action === "finish-setup";
    await mutate("/profile/setup", {
      body: { completed: finished },
      success: "You're all set. You can open setup again from Profile.",
      quiet: !finished,
      onSuccess: () => {
        setupStep = finished ? null : 0;
        history.replaceState(null, "", "#today");
      },
    });
    if (!data || data.me.setupComplete !== finished) return;
    if (finished) {
      main.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } else showSetupStep();
    return;
  }
  if (action === "set-minutes" || action === "set-grams") {
    const form = target.closest("form");
    form.elements[action.slice(4)].value = id;
    showAmount(form);
    return;
  }
  if (action === "use-device-time-zone") {
    const form = target.closest("form");
    form.elements.timeZone.value = deviceTimeZone();
    form.elements.timeZone.focus();
    return;
  }
  if (action === "nudge" && data.pair)
    return mutate("/encouragements", {
      body: { text: nudgeText },
      success: "Nudge sent 👋",
    });
  if (action === "share-open") return openShare();
  if (action === "share-close") return target.closest("dialog").close();
  if (action === "share-photo-remove") {
    historyOptions.share.photos.splice(Number(id), 1);
    return render();
  }
  if (action === "checkin") {
    await mutate("/checkins", {
      body: { mood: id, date: localDay() },
      success: "Mood shared.",
      onSuccess: () => (historyOptions.share.open = false),
    });
    return showShareProblem();
  }
  if (action === "show-post") {
    const post = main.querySelector(`[data-post="${CSS.escape(id)}"]`);
    post?.scrollIntoView({ block: "start" });
    post?.focus({ preventScroll: true });
    return;
  }
  if (action === "delete-checkin") {
    if (confirm("Delete this mood for both of you?"))
      return mutate("/checkins/" + encodeURIComponent(id), {
        method: "DELETE",
        body: undefined,
        success: "Mood deleted.",
      });
    return;
  }
  if (action === "delete-message") {
    if (confirm("Delete this message for both of you?"))
      return mutate("/encouragements/" + encodeURIComponent(id), {
        method: "DELETE",
        body: undefined,
        success: "Message deleted.",
      });
    return;
  }
  if (
    ["edit-workout", "edit-workout-photos", "edit-message"].includes(action)
  ) {
    if (
      !own(data, [...data.workouts, ...data.encouragements]).some(
        (x) => x.id === id,
      )
    )
      return;
    notice("");
    historyOptions.editingId = id;
    render();
    if (action === "edit-workout-photos") {
      const photos = main.querySelector("[data-own-photos]");
      photos?.scrollIntoView({ block: "center" });
      photos?.focus({ preventScroll: true });
      return;
    }
    main
      .querySelector(
        'form[data-form="workout-edit"] select, form[data-form="message-edit"] textarea',
      )
      ?.focus();
    return;
  }
  if (action === "cancel-post-edit") {
    const { post } = target.closest("[data-post]").dataset;
    historyOptions.editingId = null;
    notice("");
    render();
    main
      .querySelector(`[data-post="${CSS.escape(post)}"] .post-menu > summary`)
      ?.focus();
    return;
  }
  if (["week-day", "week-step", "week-metric"].includes(action) && data) {
    const { week } = historyOptions;
    historyOptions.week =
      action === "week-metric"
        ? { ...week, metric: id }
        : {
            ...week,
            day:
              action === "week-step"
                ? dayInWeek(data, week, Number(id))
                : id === localDay()
                  ? null
                  : id,
          };
    // Only this section changes, so an unfinished entry above it stays untouched.
    main.querySelector(".week").outerHTML = weekSection(
      data,
      historyOptions.week,
    );
    showPhotos();
    const buttons = [...main.querySelectorAll(`[data-action="${action}"]`)];
    (
      buttons.find((el) => el.dataset.id === id && !el.disabled) ??
      buttons.find((el) => !el.disabled)
    )?.focus({ preventScroll: true });
    return;
  }
  if (action === "filter-activities") {
    historyOptions.filter = id;
    render();
    const chosen = main.querySelector(
      '[data-action="filter-activities"][aria-pressed="true"]',
    );
    chosen?.focus({ preventScroll: true });
    chosen?.scrollIntoView({ block: "nearest", inline: "center" });
    return;
  }
  if (action === "routine-revoke" || action === "routine-revoke-all") {
    if (
      action === "routine-revoke-all" &&
      !confirm(
        "Make all your shared routines private? Your own routine completions will be kept.",
      )
    )
      return;
    await mutate("/routines/revoke", {
      body: { id: action === "routine-revoke-all" ? null : id },
      success:
        action === "routine-revoke-all"
          ? "All your routines are private."
          : "Routine made private.",
    });
    const section = main.querySelector('[data-section="Routine sharing"]');
    if (section && !noticeNode.classList.contains("error")) {
      const history = section.querySelector("details");
      if (action === "routine-revoke" && history) {
        history.open = true;
        (
          history.querySelector("button") ?? history.querySelector("summary")
        )?.focus({ preventScroll: true });
      } else section.focus({ preventScroll: true });
    }
    return;
  }
  if (
    action === "disconnect" &&
    confirm(
      "Disconnect from your partner? Shared data will no longer be visible.",
    )
  )
    return mutate("/pair/disconnect", {
      success: "Disconnected.",
    });
  if (action === "share-workout" || action === "unshare-workout")
    return mutate("/workouts/" + encodeURIComponent(id), {
      body: { shared: action === "share-workout" },
      success:
        action === "share-workout"
          ? `Shared with ${data.pair.partner.name}.`
          : "Only you can see this activity now.",
    });
  if (action === "share-invite" || action === "copy-invite") {
    if (!invite) return;
    try {
      if (action === "copy-invite") {
        await navigator.clipboard.writeText(invite.code);
        notice("Invitation code copied.");
      } else {
        const result = await shareText(
          `Join me on ZWEI. Open ${location.origin}, create your account or sign in, and enter this invitation code during setup or in Profile: ${invite.code}${registration?.codeRequired ? ". Creating an account also needs the access code for registration, which I will send you separately." : ""}`,
        );
        notice(result === "shared" ? "Invitation shared." : "");
      }
    } catch {
      notice("Select the code above and copy it manually.", true);
    }
    return;
  }
  if (action === "copy-import-key") {
    try {
      await navigator.clipboard.writeText(importKey);
      notice("Import key copied.");
    } catch {
      notice("Select the key above and copy it manually.", true);
    }
    return;
  }
  if (
    action === "import-key" &&
    (!data.workoutImport ||
      confirm(
        "Create a new key? The shortcut stops working until you paste it.",
      ))
  )
    return mutate("/import-token", { success: "Import key created." });
  if (action === "end-sign-in" && confirm("Sign out this device?"))
    return mutate("/sign-ins/end", {
      body: { id },
      success: "Device signed out.",
    });
  if (
    action === "end-other-sign-ins" &&
    confirm("Sign out all devices except this one?")
  )
    return mutate("/sign-ins/end", {
      body: { others: true },
      success: "All other devices are signed out.",
    });
  if (action === "password-link")
    return mutate("/recover", {
      body: { email: data.me.email },
      success: "Check your inbox for the link. It is valid for 30 minutes.",
    });
  if (
    action === "import-off" &&
    confirm("Turn off the import? Your activities stay in ZWEI.")
  )
    return mutate("/import-token", {
      method: "DELETE",
      success: "Import turned off.",
    });
  if (action === "invite")
    return mutate("/pair/invite", { success: "Invitation code created." });
  if (
    action === "remove-profile-photo" &&
    confirm("Remove your profile picture?")
  )
    return mutate("/profile/photo", {
      body: { photo: null },
      success: "Profile picture removed.",
    });
  if (action === "remove-workout-photo") {
    if (!confirm("Remove this photo?")) return;
    const [workoutId, photoId] = id.split("|").map(encodeURIComponent);
    // The form above the photos may have unsaved changes.
    const drafts = currentDrafts();
    return mutate(`/workouts/${workoutId}/photos/${photoId}`, {
      method: "DELETE",
      body: undefined,
      success: "Photo removed.",
      onSuccess: () => (pendingDrafts = drafts),
    });
  }
  if (action === "together-ask")
    return mutate(`/workouts/${encodeURIComponent(id)}/together`, {
      body: { together: true },
      success: () => askedMessage(id) ?? "Saved.",
    });
  if (action === "together-end") {
    const joined = isJoined(data.workouts.find((w) => w.id === id) ?? {});
    if (
      joined &&
      !confirm(
        "Separate this activity? Each of you keeps an own entry with your own photos.",
      )
    )
      return;
    return mutate(`/workouts/${encodeURIComponent(id)}/together`, {
      body: { together: false },
      success: joined ? "These are two activities again." : "Question removed.",
    });
  }
  if (action === "together-yes" || action === "together-no") {
    const accept = action === "together-yes";
    const [theirs, mine] = id.split("|");
    return mutate("/together/" + encodeURIComponent(theirs), {
      body: { accept, ...(mine ? { workoutId: mine } : {}) },
      success: accept
        ? "Confirmed. Both of you can add photos now."
        : "OK, this was not together.",
    });
  }
  if (
    action === "delete-workout" &&
    confirm(
      isJoined(data.workouts.find((w) => w.id === id) ?? {})
        ? `Delete this activity for you? ${data.pair.partner.name} keeps it with their own photos.`
        : "Delete this activity entry?",
    )
  )
    return mutate("/workouts/" + encodeURIComponent(id), {
      method: "DELETE",
      body: undefined,
      success: "Activity deleted.",
      onSuccess: () => {
        // Its own page is gone, so the collection takes its place.
        if (activityRoute(location.hash)?.id)
          history.replaceState(null, "", routeHash());
      },
    });
  if (
    action === "delete-weight" &&
    confirm("Delete this private weight entry?")
  )
    return mutate("/weights/" + encodeURIComponent(id), {
      method: "DELETE",
      body: undefined,
    });
  if (action === "sport-template") {
    const template = {
      walk: ["Phone walk", 20],
      mobility: ["Mobility together", 10],
      training: ["Training together", data.training.plan?.minutes ?? 30],
      parallel: ["Parallel workout", 30],
      dance: ["Dancing", 10],
    }[id];
    const form = main.querySelector('form[data-form="sport-date"]');
    if (template && form) {
      form.closest("details").open = true;
      form.elements.title.value = template[0];
      form.elements.minutes.value = template[1];
      form.elements.date.focus();
    }
    return;
  }
  if (action === "date-calendar") {
    const event = data.dates.find((x) => x.id === id);
    const binding = data;
    const seq = generation;
    if (!event) return;
    busy = true;
    try {
      const verified = normalize(await request("/dashboard", { binding }));
      const current = verified.dates.find((x) => x.id === id);
      if (
        seq !== generation ||
        !data ||
        verified.me.id !== binding.me.id ||
        verified.pair?.id !== binding.pair?.id ||
        !current ||
        current.scheduleRevision !== event.scheduleRevision ||
        current.status !== "accepted" ||
        Date.parse(current.date) <= Date.now()
      )
        throw new ApiError(
          "This date was changed. Check the latest details and try again.",
          409,
        );
      const delivered = await deliverFile({
        content: calendarEvent(current),
        name: "ZWEI-workout-date.ics",
        type: "text/calendar",
      });
      notice(
        {
          shared: "Calendar file shared.",
          downloaded: "Calendar file downloaded.",
          cancelled: "",
        }[delivered],
      );
    } catch (err) {
      if (err.status === 409 && data) {
        await showLatest(err);
        render();
      } else fail(err);
    } finally {
      busy = false;
    }
    return;
  }
  if (action.startsWith("date-")) {
    const wholeSeries = action === "date-cancel-series";
    if (
      action.startsWith("date-cancel") &&
      !confirm(
        wholeSeries
          ? "Cancel this workout date and all later weeks?"
          : "Cancel this workout date?",
      )
    )
      return;
    const event = data.dates.find((x) => x.id === id);
    if (!event) return;
    return mutate("/dates/" + encodeURIComponent(id), {
      body: {
        action: wholeSeries ? "cancel" : action.slice(5),
        // A repeated date is answered once for all its weeks.
        series:
          Boolean(event.seriesId) && (wholeSeries || action !== "date-cancel"),
        expectedDate: event.date,
        expectedRevision: event.scheduleRevision,
      },
    });
  }
  if (action === "meal-delete") {
    if (confirm("Delete this cooking date plan for both of you?"))
      return mutate("/meals/" + encodeURIComponent(id), {
        method: "DELETE",
        body: undefined,
      });
    return;
  }
  if (action.startsWith("meal-")) {
    const meal = data.meals.find((x) => x.id === id);
    if (!meal) return;
    return mutate("/meals/" + encodeURIComponent(id), {
      body: { state: action.slice(5), expectedRevision: meal.revision },
    });
  }
  if (action === "export") {
    busy = true;
    const source = data;
    try {
      const result = await request("/export", { binding: source });
      if (
        !data ||
        data.me.id !== source.me.id ||
        data.pair?.id !== source.pair?.id
      )
        throw new ApiError("Account context changed.", 409);
      const delivered = await deliverFile({
        content: JSON.stringify(result, null, 2),
        name: "ZWEI-my-data.json",
        type: "application/json",
      });
      notice(
        delivered === "cancelled"
          ? "Export cancelled."
          : "Personal account data exported.",
      );
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }
});
// Keeps calories and nutrients next to an amount that is being changed.
function showAmount(form) {
  const preview = form.querySelector("[data-amount-preview]");
  if (!preview) return;
  const [postId, itemId] = form.elements.id.value.split("/");
  const food =
    form.dataset.form === "nutrition-item"
      ? data.mealPosts
          .find((post) => post.id === postId)
          ?.items.find((item) => item.id === itemId)
      : offered(nutrition, diaryOptions(), form.elements.id.value);
  if (food)
    preview.innerHTML = amountPreview(food, Number(form.elements.grams.value));
}
// Keeps the calculated calorie limit next to the values it follows from.
function showLimit(form) {
  const preview = form.querySelector("[data-limit-preview]");
  if (preview)
    preview.innerHTML = limitPreview(
      enteredPlan(fields(form)),
      data.me.weightGoalKg ?? null,
      data.caloriePlan,
    );
}
main.addEventListener("input", (event) => {
  // Adding a photo renders the page again and must keep these values.
  const { name, value, form } = event.target;
  if (form?.dataset.form === "moment" && name === "text")
    historyOptions.share.text = value;
  if (form?.dataset.form === "food-search") {
    nutrition.search = value;
    nutrition.open = nutrition.picked = null;
    if (nutrition.foundFor !== value.trim()) {
      nutrition.found = [];
      nutrition.foundFor = nutrition.foundStatus = "";
    }
    // The text is kept in memory and is not an unsaved entry.
    event.target.defaultValue = value;
    showResults();
  }
  if (form && name === "grams") showAmount(form);
  if (form) showLimit(form);
  if (form?.dataset.form === "nutrition-post" && name) {
    if (["title", "date", "slot"].includes(name)) nutrition.post[name] = value;
    else if (name === "valuesShared")
      nutrition.post.valuesShared = event.target.checked;
    else nutrition.post.values[name] = value;
  }
  const estimate = event.target.closest('[data-form="nutrition-estimate"]');
  if (estimate && nutrition.estimate) {
    try {
      const rows = reviewedIngredients(fields(estimate), nutrition.estimate);
      estimate.querySelector("[data-total]").textContent =
        `${kcal(mealCalories(rows))} kcal`;
    } catch {
      // The total stays until the values are complete again.
    }
  }
  if (event.target.matches('input[type="datetime-local"]'))
    updateSchedulePreview(event.target.form);
});
// A tap beside the sheet closes it. What was entered stays for the next time.
main.addEventListener("click", (event) => {
  if (event.target.id === "share") event.target.close();
});
// An open post menu closes with a choice, a tap elsewhere or Escape. Adding a photo
// keeps it open, because its file field is still needed.
const openMenu = () => main.querySelector(".post-menu[open]");
document.addEventListener("click", ({ target }) => {
  const menu = openMenu();
  if (menu && (!menu.contains(target) || target.closest("[data-action]")))
    menu.open = false;
});
document.addEventListener("keydown", (event) => {
  const menu = openMenu();
  if (event.key !== "Escape" || !menu) return;
  menu.open = false;
  menu.querySelector("summary").focus();
});
// Close events do not bubble either.
main.addEventListener(
  "close",
  (event) => {
    if (event.target.id !== "share") return;
    historyOptions.share.open = false;
    main.querySelector(".share-open")?.focus({ preventScroll: true });
  },
  true,
);
// Toggle events do not bubble.
main.addEventListener(
  "toggle",
  (event) => {
    const { entry } = event.target.dataset ?? {};
    if (event.target.matches(".post-menu[open]"))
      event.target
        .querySelector(".post-menu-items")
        .scrollIntoView({ block: "nearest" });
    if (entry && event.target.open) historyOptions.openEntries.add(entry);
    else if (entry && event.target.isConnected)
      historyOptions.openEntries.delete(entry);
  },
  true,
);
main.addEventListener("change", (event) => {
  if (event.target.matches("[data-diary-date]")) {
    if (event.target.value) setDay(event.target.value);
    nutrition.open = null;
    render();
    return;
  }
  if (event.target.matches("[data-diary-slot]")) {
    nutrition.adding = event.target.value;
    render();
    main.querySelector("[data-diary-slot]")?.focus({ preventScroll: true });
    return;
  }
  if (event.target.matches("[data-meal-photo]")) {
    const [file] = event.target.files;
    if (file && !busy && data) estimateFromPhoto(file);
    return;
  }
  if (event.target.matches("[data-gpx-file]")) {
    const [file] = event.target.files;
    // Choosing the same file again must be noticed.
    if (file && !busy && data)
      reviewGpx(file).finally(() => (event.target.value = ""));
    return;
  }
  if (event.target.matches("[data-workout-photo]")) {
    const files = [...event.target.files];
    if (files.length && !busy && data)
      addWorkoutPhotos(event.target.dataset.workoutPhoto, files);
    return;
  }
  if (event.target.matches("[data-share-photo]")) {
    if (event.target.files.length && !busy && data)
      chooseSharePhotos(event.target);
    return;
  }
  if (event.target.matches("[data-post-photo]")) {
    if (event.target.files.length && !busy && data)
      choosePostPhotos(event.target);
    return;
  }
});
document.querySelector(".skip").addEventListener("click", (event) => {
  event.preventDefault();
  main.focus({ preventScroll: true });
  main.scrollIntoView({ block: "start" });
});
// Each step in the browser history remembers where it was opened from and how far it
// was scrolled, so that going back from an activity returns to its place in the list.
main.addEventListener("click", (event) => {
  const link = event.target.closest?.('a[href^="#"]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
  if (link.matches("[data-back]") && history.state?.from === link.hash) {
    event.preventDefault();
    history.back();
  } else history.replaceState({ ...history.state, scroll: window.scrollY }, "");
});
window.addEventListener("hashchange", (event) => {
  if (openAccountLink()) return;
  photoViewer.close();
  if (!history.state)
    history.replaceState({ from: new URL(event.oldURL).hash }, "");
  historyOptions.editingId = null;
  historyOptions.share.open = false;
  // Coming back later starts with the day again, unless a meal was begun.
  if (safeTab(location.hash) !== "nutrition" && !hasMeal(nutrition)) {
    showAdding(null);
    setDay(null);
  }
  pendingDrafts = pendingDrafts.filter(
    (draft) => !/^(workout|message)-edit/.test(draft.key),
  );
  render();
  main.focus({ preventScroll: true });
  window.scrollTo(0, history.state?.scroll ?? 0);
  if (focusForm) {
    const form = main.querySelector(`form[data-form="${focusForm}"]`);
    focusForm = null;
    form?.scrollIntoView({ block: "center" });
    form?.querySelector('input[type="date"]')?.focus({ preventScroll: true });
    return;
  }
  if (data && !hasFormDraft()) refresh({ soft: true });
});
window.addEventListener("offline", () => {
  if (data) {
    notice("Connection interrupted. Private view hidden.", true);
    suspend();
  }
});
window.addEventListener("online", () => {
  if (recovery && !locked && storedActor()) refresh();
});
window.addEventListener("storage", (event) => {
  if (
    event.key === deviceActorKey &&
    storedActor() &&
    event.newValue !== storedActor() &&
    !locked
  ) {
    lock({ clearRemembered: false });
    notice("The remembered account changed. Please sign in again.");
  }
});
function hasFormDraft() {
  return Boolean(
    historyOptions.editingId ||
      historyOptions.share.open ||
      // A photo chosen from an open menu must not lose its field.
      main.querySelector(".post-menu[open]") ||
      main.querySelector("input:focus,select:focus,textarea:focus") ||
      Array.from(main.querySelectorAll("input,textarea,select")).some(isDirty),
  );
}
document.addEventListener("visibilitychange", () => {
  if (
    document.visibilityState === "visible" &&
    !busy &&
    (data ? !hasFormDraft() : recovery && storedActor())
  )
    refresh();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  updates.remind();
  updates.check();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  pushDevice.clear().catch(() => {});
  if (data) pushDevice.badge(openQuestions());
});
pushDevice.clear().catch(() => {});
navigator.serviceWorker?.addEventListener("message", ({ data: message }) => {
  const tab = safeTab("#" + String(message?.open));
  if (!message?.open || !data || recovery) return;
  if (location.hash === "#" + tab) refresh({ soft: true });
  else location.hash = "#" + tab;
});
window.addEventListener("online", () => updates.check());
setInterval(() => {
  if (!document.hidden) updates.check();
}, 300000);
updates.check();
// Refresh unobtrusively only when no form has a draft, keeping partner changes current.
setInterval(() => {
  if (data && !busy && !document.hidden && !hasFormDraft()) refresh();
}, 45000);
if (openAccountLink()) {
  // The token stays in memory only, and the previous account view is locked.
} else if (sessionBinding.locked()) {
  locked = true;
  render();
} else if (storedActor()) {
  // Continues an interrupted recording at once, even without a connection.
  recorder.sync(storedActor());
  trainer.sync(storedActor());
  refresh();
} else {
  render();
}
if ("serviceWorker" in navigator && window.isSecureContext)
  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .catch(() => {});
