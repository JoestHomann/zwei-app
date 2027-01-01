import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  alex,
  closeBrowser,
  main,
  notice,
  openBrowser,
  openProfile,
  openTab,
  post,
  sam,
  signIn,
  startCouple,
} from "./couple.mjs";

before(openBrowser);
after(closeBrowser);

test("two people register, verify their email and connect", async (t) => {
  const { phone, takeMail, problems } = await startCouple(t, {
    accounts: false,
  });
  const register = async (name) => {
    const page = await phone();
    const email = `${name.toLowerCase()}@example.invalid`;
    const password = `synthetic-password-${name}`;
    await main(page).getByRole("button", { name: "Register" }).click();
    await page.getByLabel("Your name").fill(name);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await main(page).getByRole("button", { name: "Create account" }).click();
    await page.getByRole("heading", { name: "Verify your email" }).waitFor();
    await page.goto((await takeMail(email)).link);
    await page.getByLabel("Your password").fill(password);
    await page.getByRole("button", { name: "Verify email address" }).click();
    await notice(page, "Email verified.");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await main(page).getByRole("button", { name: "Sign in" }).last().click();
    for (const step of [1, 2, 3, 4]) {
      await page.getByText(`Step ${step} of 5`).waitFor();
      await page.getByRole("button", { name: "Not now" }).click();
    }
    await page.getByText("Step 5 of 5").waitFor();
    return page;
  };
  const mia = await register("Mia");
  const jonas = await register("Jonas");
  await mia.getByRole("button", { name: /invitation code/i }).click();
  await notice(mia, "Invitation code created.");
  const code = await mia.locator(".code").innerText();
  await jonas.getByLabel(/code/i).fill(code.trim());
  await jonas.locator('[data-form="join"] button[type="submit"]').click();
  await jonas.getByText("You're connected with Mia.").waitFor();
  await jonas.getByRole("button", { name: "Go to Today" }).click();
  await jonas.getByRole("button", { name: "Send a nudge" }).click();
  await notice(jonas, "Nudge sent");
  await jonas.getByText("You sent a nudge").waitFor();
  await mia.reload();
  await mia.getByRole("button", { name: "Skip setup" }).click();
  await post(mia, "Thinking of you").waitFor();
  assert.deepEqual(problems, []);
});

// Closing the page and opening a new one loses the same state as leaving the app on a phone.
const reopen = async (page) => {
  const context = page.context();
  await page.close();
  const next = await context.newPage();
  await next.goto("/");
  return next;
};
const today = (page) =>
  page.getByRole("heading", { name: "Today", level: 1 }).waitFor();
const signInForm = (page) => page.getByLabel("Email").waitFor();

test("a phone stays signed in after ZWEI was closed, until signing out", async (t) => {
  const { phone, problems } = await startCouple(t);
  let page = await phone();
  await signIn(page, alex);
  page = await reopen(page);
  await today(page);
  await page.evaluate(() => (location.hash = "#profile"));
  await page.getByRole("button", { name: "Sign out" }).click();
  await signInForm(page);
  await signInForm(await reopen(page));
  assert.deepEqual(problems, []);
});

test("a lost phone can be signed out from another device", async (t) => {
  const { phone, takeMail, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await signIn(second, alex);
  assert.match((await takeMail(alex.email)).subject, /New sign-in/);
  // The test account was also created with a sign-in of its own.
  await openProfile(first);
  await first.getByText("Signed-in devices").click();
  const devices = first.locator('[data-entry="sign-ins"]');
  await devices.getByText("This device", { exact: true }).waitFor();
  assert.equal(await devices.locator("li").count(), 3);
  first.on("dialog", (dialog) => dialog.accept());
  await devices
    .getByRole("button", { name: /^Sign out / })
    .first()
    .click();
  await notice(first, "Device signed out.");
  // The list stays open and shows the change.
  await devices.getByText("This device", { exact: true }).waitFor();
  assert.equal(await devices.locator("li").count(), 2);

  await second.reload();
  await signInForm(second);
  await devices.getByRole("button", { name: "Email me a link" }).click();
  await notice(first, "Check your inbox");
  assert.deepEqual(problems, []);
});

test("a shared device asks for the password again after ZWEI was closed", async (t) => {
  const { phone, problems } = await startCouple(t);
  const page = await phone();
  await page.getByLabel("Keep me signed in on this device").uncheck();
  await signIn(page, alex);
  await signInForm(await reopen(page));
  assert.deepEqual(problems, []);
});

test("a shared activity can be answered and made private again", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await signIn(second, sam);

  await openTab(first, "Activity");
  await first.getByText("Add a past activity").click();
  const form = first.locator('[data-form="workout"]');
  await form.getByLabel("What did you do?").selectOption("Walking");
  await form.getByLabel("Duration in minutes").fill("37");
  await form.getByLabel("Note (optional)").fill("Along the river");
  await form.getByLabel(/^Active calories/).fill("212");
  await form.getByLabel(/^Share with Sam/).check();
  await form.getByRole("button", { name: "Save activity" }).click();
  await notice(first, "Activity saved!");

  await second.reload();
  const shared = post(second, "Along the river");
  await shared.locator(".big").getByText("37").waitFor();
  assert.doesNotMatch(await shared.innerText(), /212|kcal/);
  await shared.getByRole("button", { name: "React", exact: true }).click();
  await second.getByRole("button", { name: "❤️" }).click();
  await shared.getByRole("button", { name: /^Your reaction: ❤️/ }).waitFor();
  await shared.getByText("Reply", { exact: true }).click();
  await shared.getByLabel("Your reply").fill("Lovely!");
  await shared.getByRole("button", { name: "Send" }).click();
  await notice(second, "Reply sent.");

  await openTab(first, "Today");
  const own = post(first, "Along the river");
  await own.getByText("❤️ Sam reacted").waitFor();
  await own.getByText("Lovely!").waitFor();

  await openProfile(first);
  await first
    .locator('[data-section="Your activities"]')
    .getByRole("link", { name: /Walking.*37 min/ })
    .click();
  const page = first.locator(".activity-page");
  await page.getByText("Along the river").waitFor();
  await page.getByText("Only you can see the calories.").waitFor();
  await page.getByLabel("Options for this activity").click();
  await page.getByRole("button", { name: "Make private" }).click();
  await notice(first, "Only you can see this activity now.");
  await page.getByLabel("Options for this activity").click();
  await page.getByRole("button", { name: "Share with Sam" }).waitFor();

  await second.reload();
  await second.getByRole("heading", { name: "Today", level: 1 }).waitFor();
  assert.equal(await post(second, "Along the river").count(), 0);
  assert.doesNotMatch(await main(second).textContent(), /Lovely!/);
  assert.deepEqual(problems, []);
});

test("a photo, a message and a mood are shared from one place", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await signIn(second, sam);
  const sheet = first.getByRole("dialog", { name: "Share with Sam" });
  const openSheet = () =>
    first.getByRole("button", { name: "Share something" }).click();

  // The typed caption survives closing the sheet and a lost connection.
  await openSheet();
  await sheet.getByLabel("Message").fill("Sunrise by the lake");
  await sheet.getByRole("button", { name: "Close" }).click();
  await sheet.waitFor({ state: "hidden" });
  await openSheet();
  await sheet
    .locator("[data-share-photo]")
    .setInputFiles(new URL("../../web/icon-512.png", import.meta.url).pathname);
  await sheet.getByRole("img", { name: "Your photo" }).waitFor();
  await first.context().setOffline(true);
  await first.getByText("Your unsaved entry is kept.").waitFor();
  await first.context().setOffline(false);
  await sheet.getByRole("img", { name: "Your photo" }).waitFor();
  assert.equal(
    await sheet.getByLabel("Caption (optional)").inputValue(),
    "Sunrise by the lake",
  );
  await sheet.getByRole("button", { name: "Share", exact: true }).click();
  await notice(first, "Photo shared.");
  assert.equal(await sheet.count(), 0);

  await openSheet();
  await sheet.getByRole("button", { name: "I'm feeling good" }).click();
  await notice(first, "Mood shared.");

  // The partner sees both at the top and reaches the post from there.
  await second.reload();
  const top = second.getByRole("region", { name: "You two today" });
  await top.getByText("I'm feeling good").waitFor();
  const moment = top.getByRole("button", { name: /Sunrise by the lake/ });
  await moment.locator("img[src^=blob]").waitFor();
  await moment.click();
  const shared = post(second, "Sunrise by the lake");
  await shared.getByRole("button", { name: "React", exact: true }).click();
  await second.getByRole("button", { name: "👏" }).click();
  await shared.getByRole("button", { name: /^Your reaction: 👏/ }).waitFor();
  assert.equal(await shared.getByRole("button", { name: "Delete" }).count(), 0);

  first.on("dialog", (dialog) => dialog.accept());
  await first.reload();
  const own = post(first, "Sunrise by the lake");
  const menu = own.getByLabel("Options for your post");
  await menu.click();
  await first.keyboard.press("Escape");
  await own
    .getByRole("button", { name: "Delete" })
    .waitFor({ state: "hidden" });
  await menu.click();
  await own.getByRole("button", { name: "Edit caption" }).click();
  const editor = first.locator('[data-form="message-edit"]');
  await editor.getByLabel("Caption (optional)").fill("Sunset by the lake");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await notice(first, "Message updated.");
  const edited = post(first, "Sunset by the lake");
  await edited.getByText("Edited").waitFor();
  await edited.getByLabel("Options for your post").click();
  await edited.getByRole("button", { name: "Delete" }).click();
  await notice(first, "Message deleted.");
  await second.reload();
  await top.getByText("I'm feeling good").waitFor();
  assert.equal(await post(second, "by the lake").count(), 0);
  assert.deepEqual(problems, []);
});

test("own posts are corrected from their menu in Today", async (t) => {
  const { phone, problems } = await startCouple(t);
  const page = await phone();
  page.on("dialog", (dialog) => dialog.accept());
  await signIn(page, alex);
  const run = post(page, "Running");
  const choose = async (name) => {
    await run.getByLabel("Options for your post").click();
    await run.getByRole("button", { name }).click();
  };
  await choose("Edit");
  const form = page.locator('[data-form="workout-edit"]');
  await form.getByLabel("Note (optional)").fill("With new shoes");
  await form.getByRole("button", { name: "Save changes" }).click();
  await notice(page, "Activity updated.");
  await run.getByText("With new shoes").waitFor();

  await run.getByLabel("Options for your post").click();
  await run
    .locator("[data-workout-photo]")
    .setInputFiles(new URL("../../web/icon-512.png", import.meta.url).pathname);
  await notice(page, "Photo added.");
  await run.locator("img[src^=blob]").waitFor();

  await choose("Make private");
  await notice(page, "Only you can see this activity now.");
  assert.equal(await run.count(), 0);

  // A meal opens in Nutrition, where it was made.
  await openTab(page, "Nutrition");
  await page.getByRole("button", { name: "Add food to lunch" }).click();
  const meal = page.locator('[data-form="nutrition-post"]');
  await page.getByText("Enter a whole meal or only calories").click();
  await meal.getByLabel("What did you eat?").fill("Soup");
  await meal.getByRole("button", { name: "Share with Sam" }).click();
  await notice(page, "Shared with Sam.");
  await openTab(page, "Today");
  const soup = post(page, "Soup");
  await soup.getByLabel("Options for your post").click();
  await soup.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("heading", { name: "Edit meal", level: 1 }).waitFor();
  assert.equal(await meal.getByLabel("What did you eat?").inputValue(), "Soup");
  await meal.getByLabel("What did you eat?").fill("Tomato soup");
  await meal.getByRole("button", { name: "Save changes" }).click();
  await notice(page, "Meal updated.");
  await page
    .locator('[data-section="Lunch"]')
    .getByText("Tomato soup")
    .waitFor();
  assert.deepEqual(problems, []);
});

test("an old activity is found in the collection, corrected and deleted", async (t) => {
  const { phone, problems } = await startCouple(t);
  const page = await phone({ viewport: { width: 390, height: 500 } });
  page.on("dialog", (dialog) => dialog.accept());
  await signIn(page, alex);
  await openProfile(page);
  await page.getByRole("link", { name: "See all 3" }).click();
  await page.getByRole("heading", { name: "Activities", level: 1 }).waitFor();
  const entries = page.locator(".activity");
  assert.equal(await entries.count(), 3);
  await page.getByRole("button", { name: "Walking" }).click();
  assert.equal(await entries.count(), 1);
  await page.getByRole("button", { name: "All", exact: true }).click();

  // Going back returns to the same place in the list.
  const last = entries.last();
  await last.scrollIntoViewIfNeeded();
  const place = await page.evaluate(() => scrollY);
  assert.ok(place > 0);
  await last.click();
  await page.getByRole("heading", { name: "Walking", level: 1 }).waitFor();
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.getByRole("link", { name: "Activities", exact: true }).click();
  await page.getByRole("heading", { name: "Activities", level: 1 }).waitFor();
  await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, place);

  await last.click();
  const options = page.getByLabel("Options for this activity");
  await options.click();
  await page
    .locator("[data-workout-photo]")
    .setInputFiles(new URL("../../web/icon-512.png", import.meta.url).pathname);
  await notice(page, "Photo added. Only you can see it.");
  await page.locator(".post-photo img[src^=blob]").waitFor();
  await options.click();
  await page.getByRole("button", { name: "Edit" }).click();
  const form = page.locator('[data-form="workout-edit"]');
  await form.getByRole("button", { name: "Cancel" }).click();
  await options.click();
  await page.getByRole("button", { name: "Edit" }).click();
  await form.getByLabel("Duration in minutes").fill("36");
  await form.getByRole("button", { name: "Save changes" }).click();
  await notice(page, "Activity updated.");
  await page.locator(".activity-figures").getByText("36").waitFor();

  await page.getByRole("link", { name: "Activities", exact: true }).click();
  await last.locator("img[src^=blob]").waitFor();
  await last.click();
  await options.click();
  await page.getByRole("button", { name: "Delete" }).click();
  await notice(page, "Activity deleted.");
  await page.getByRole("heading", { name: "Activities", level: 1 }).waitFor();
  assert.equal(await entries.count(), 2);
  await page
    .getByRole("link", { name: "Profile", exact: true })
    .first()
    .click();
  await page.locator(".profile-card").waitFor();
  assert.deepEqual(problems, []);
});

test("the own week is explored by day without losing an unfinished entry", async (t) => {
  const { phone, problems } = await startCouple(t);
  const page = await phone();
  await signIn(page, alex);
  await openTab(page, "Activity");
  const week = page.locator(".week");
  await week.getByRole("heading", { name: "Today" }).waitFor();
  await week.getByText("burned in one activity").waitFor();
  await week.locator(".activity", { hasText: "Running" }).waitFor();

  await page.getByText("Add a past activity").click();
  await page.getByLabel("Duration in minutes").fill("37");
  await week.getByRole("button", { name: "Minutes" }).click();
  const today = week.locator('.day-week [aria-pressed="true"]');
  assert.match(await today.getAttribute("aria-label"), /, 42 min$/);
  await week.getByRole("button", { name: "Previous week" }).click();
  await week.getByText("Last week", { exact: true }).waitFor();
  await week.getByRole("heading", { name: "Whole week" }).waitFor();
  await week.getByRole("button", { name: "Next week" }).click();
  await week.getByText("This week", { exact: true }).waitFor();
  // Next week is not available, so the focus moves to the button that is.
  const focused = await page.evaluate(() =>
    document.activeElement.getAttribute("aria-label"),
  );
  assert.equal(focused, "Previous week");
  assert.equal(await page.getByLabel("Duration in minutes").inputValue(), "37");

  await week.locator(".activity", { hasText: "Running" }).click();
  await page.getByRole("heading", { name: "Running", level: 1 }).waitFor();
  assert.deepEqual(problems, []);
});
test("a Strava run is imported from its file and shared without the map", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await signIn(second, sam);
  const start = Date.now() - 3600000;
  const points = Array.from(
    { length: 451 },
    (_, i) =>
      `<trkpt lat="${52.5 + i * 0.0001}" lon="${13.4 + Math.sin(i / 40) * 0.004}"><time>${new Date(start + i * 5000).toISOString()}</time></trkpt>`,
  );
  const choose = (content) =>
    first.locator("[data-gpx-file]").setInputFiles({
      name: "Morning_Run.gpx",
      mimeType: "application/gpx+xml",
      buffer: Buffer.from(content),
    });
  const gpx = `<gpx creator="StravaGPX"><trk><name>Morning Run</name><type>running</type><trkseg>${points.join("")}</trkseg></trk></gpx>`;

  await openTab(first, "Activity");
  await first.getByText("Import from Strava").click();
  await choose("not a track");
  await notice(first, "This is not a GPX file.");
  await choose(gpx);
  const review = first.locator("#recorder");
  await review.getByRole("heading", { name: "Save activity" }).waitFor();
  assert.equal(
    await review.getByRole("button", { name: "Continue" }).count(),
    0,
  );
  // The review survives a restart, because iPhones may close a web app at any time.
  await first.reload();
  await review.getByLabel("Note (optional)").fill("Imported lap");
  await review.getByLabel(/^Share with Sam/).check();
  await review.getByRole("button", { name: "Save activity" }).click();
  await notice(first, "Activity saved!");

  await second.reload();
  const shared = post(second, "Imported lap");
  await shared.getByText(/km/).first().waitFor();
  assert.equal(await shared.locator("[data-route-map]").count(), 0);

  // The owner sees the route on the page of the activity.
  await openProfile(first);
  await first
    .locator('[data-section="Your activities"]')
    .getByRole("link", { name: /Running.*km/ })
    .click();
  await first.locator("[data-route-map] polyline").first().waitFor();

  await openTab(first, "Activity");
  await first.getByText("Import from Strava").click();
  await choose(gpx);
  await review.getByRole("button", { name: "Save activity" }).click();
  await review.getByText("already in your activities").waitFor();
  assert.deepEqual(problems, []);
});

test("a proposed workout date is accepted by the partner", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await signIn(second, sam);

  await openTab(first, "Plan");
  await first.getByText("Suggest a workout date").click();
  const form = first.locator('[data-form="sport-date"]');
  await form.getByLabel("What's your plan?").fill("Phone walk at dusk");
  const day = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await form.getByLabel("Date and time").fill(`${day}T18:30`);
  await form.getByRole("button", { name: "Propose date" }).click();
  await notice(first, "Workout date proposed.");

  await second.reload();
  await openTab(second, "Plan");
  await second.getByRole("link", { name: /1 proposal to answer/ }).waitFor();
  await second.getByRole("button", { name: "Accept" }).click();
  await notice(second, "Saved.");
  const agreed = (page) =>
    page
      .locator("details[data-entry]")
      .filter({ hasText: "Phone walk at dusk" })
      .locator("summary")
      .first();
  assert.match(await agreed(second).innerText(), /18:30[\s\S]*Confirmed/i);

  await openTab(first, "Today");
  await openTab(first, "Plan");
  await agreed(first).getByText("Confirmed").waitFor();
  assert.deepEqual(problems, []);
});

test("a shared date starts the own workout of both", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  first.on("dialog", (dialog) => dialog.accept());
  await signIn(first, alex);
  await signIn(second, sam);
  await openTab(first, "Plan");
  const plan = first.locator('[data-section="Your training"]');
  await plan.getByText("Create my plan").first().click();
  await plan.getByRole("button", { name: "Create my plan" }).click();
  await notice(first, "Your training plan is ready.");
  await plan
    .getByRole("button", { name: "Train at the same time as Sam" })
    .click();
  const form = first.locator('[data-form="sport-date"]');
  assert.equal(
    await form.getByLabel("What's your plan?").inputValue(),
    "Training together",
  );
  // Close enough to start right away.
  const soon = await first.evaluate(() => {
    const at = new Date(Date.now() + 5 * 60000);
    return new Date(at - at.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  });
  await form.getByLabel("Date and time").fill(soon);
  await form.getByRole("button", { name: "Propose date" }).click();
  await notice(first, "Workout date proposed.");

  await second.reload();
  await openTab(second, "Plan");
  await second.getByRole("button", { name: "Accept" }).click();
  await notice(second, "Saved.");
  const date = (page) =>
    page
      .locator("details[data-entry]")
      .filter({ hasText: "Training together" })
      .first();
  // Without an own plan only recording is offered.
  if (!(await date(second).evaluate((el) => el.open)))
    await date(second).locator("summary").first().click();
  await date(second).getByRole("button", { name: "Start recording" }).waitFor();
  assert.equal(
    await date(second)
      .getByRole("button", { name: "Start my workout" })
      .count(),
    0,
  );

  await first.reload();
  await openTab(first, "Plan");
  await date(first).locator("summary").first().click();
  await date(first).getByRole("button", { name: "Start my workout" }).click();
  const screen = first.locator("#trainer");
  const tap = (name) => screen.getByRole("button", { name }).click();
  await tap("I'm warm");
  await tap("Set done");
  await tap("End");
  assert.ok(await screen.getByLabel("Share with Sam").isChecked());
  await tap("Save workout");
  await screen.waitFor({ state: "hidden" });
  await openTab(first, "Plan");
  await first.getByText("You: done · Sam: pending").waitFor({
    state: "attached",
  });
  assert.deepEqual(problems, []);
});

test("a meal survives a lost connection and is saved once", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await openTab(first, "Nutrition");
  await first.getByRole("button", { name: "Add food to dinner" }).click();
  await first.getByText("Enter a whole meal or only calories").click();
  const meal = first.locator('[data-form="nutrition-post"]');
  await meal.getByLabel("What did you eat?").fill("Evening bowl");

  // The server stores the meal, but the answer never arrives.
  await first.route("**/api/meal-posts", async (route) => {
    await route.fetch();
    await route.abort("connectionreset");
  });
  await first.route("**/api/dashboard", (route) => route.abort());
  await meal.getByRole("button", { name: "Share with Sam" }).click();
  await first
    .getByRole("heading", { name: /can't be reached|You're offline/ })
    .waitFor();
  assert.doesNotMatch(await main(first).innerText(), /Evening bowl/);

  await first.unrouteAll();
  await first.getByRole("button", { name: "Try again" }).click();
  await notice(first, "Your last entry was already saved.");
  const saved = first
    .locator('[data-section="Dinner"]')
    .getByText("Evening bowl");
  assert.equal(await saved.count(), 1);

  await signIn(second, sam);
  assert.equal(await post(second, "Evening bowl").count(), 1);
  assert.deepEqual(problems, []);
});

test("foods are added to a part of the day, corrected, shared and repeated", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await openTab(first, "Nutrition");
  const breakfast = first.locator('[data-section="Breakfast"]');
  const add = (name) => first.getByRole("button", { name: `Add ${name}` });
  await add("food to breakfast").click();
  await first.getByRole("button", { name: "Basics" }).click();

  // The answer to the first tap is lost. The food is there once afterwards.
  await first.route("**/api/diary", async (route) => {
    await route.fetch();
    await route.abort("connectionreset");
  });
  await first.route("**/api/dashboard", (route) => route.abort());
  await add("60 g Oats").or(add("100 g Oats, dry")).click();
  await first
    .getByRole("heading", { name: /can't be reached|You're offline/ })
    .waitFor();
  await first.unrouteAll();
  await first.getByRole("button", { name: "Try again" }).click();
  const search = first.getByLabel("Search foods");
  await search.waitFor();
  await search.pressSequentially("banane");
  assert.equal(await search.inputValue(), "banane");
  await first.getByRole("button", { name: /^Banana/ }).click();
  const amount = first.locator('[data-form="nutrition-food-add"]');
  await amount.getByLabel("Amount (grams)").fill("100");
  await amount.getByText("89 kcal").waitFor();
  await amount.getByRole("button", { name: "Add to breakfast" }).click();
  await notice(first, "Banana added to breakfast.");
  await first.getByRole("button", { name: "Done" }).click();
  await breakfast.getByText("468").waitFor();
  assert.equal(await breakfast.locator(".foods > li").count(), 2);

  await breakfast.getByRole("button", { name: /^Oats, dry/ }).click();
  const change = breakfast.locator('[data-form="nutrition-item"]');
  await change.getByRole("button", { name: "50 g", exact: true }).click();
  await change.getByText("190 kcal").waitFor();
  await change.getByRole("button", { name: "Save amount" }).click();
  await notice(first, "Amount saved.");
  await breakfast.getByText("279").waitFor();
  await breakfast.getByRole("button", { name: "Share" }).click();
  await notice(first, "Shared with Sam.");
  await signIn(second, sam);
  await post(second, "Breakfast").getByText("Banana 100 g").waitFor();

  // The same breakfast is entered for the day before the oldest one, then repeated.
  await first.getByRole("button", { name: "Previous day" }).click();
  await add("food to breakfast").click();
  await add("100 g Banana").click();
  await notice(first, "Banana added to breakfast.");
  await first.getByRole("button", { name: "Done" }).click();
  await first.getByRole("button", { name: "Next day" }).click();
  await add("food to breakfast").click();
  const last = first.locator(".meal-list", { hasText: "Last breakfasts" });
  await last.getByText("Yesterday · 1 food").waitFor();
  await last.getByRole("button", { name: "Add Banana" }).click();
  await notice(first, "The same foods added to breakfast.");
  await first.getByRole("button", { name: "Done" }).click();
  // What is added after sharing stays private.
  await breakfast.getByText("Only you").waitFor();
  await breakfast.getByText("Shared with Sam").waitFor();
  assert.deepEqual(problems, []);
});

test("a breakfast is saved by name, planned for tomorrow and ticked off today", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await openTab(first, "Nutrition");
  const slot = (name) => first.locator(`[data-section="${name}"]`);
  const press = (name) => first.getByRole("button", { name, exact: true });
  await first.getByText("Daily goal · only for you").click();
  await first.getByLabel("Energy (kcal)").fill("1300");
  await first.getByLabel("Protein (g)").fill("60");
  await press("Save daily goal").click();
  await notice(first, "Daily goal saved.");

  await press("Add food to breakfast").click();
  await press("Basics").click();
  await first.getByRole("button", { name: /^Add .*Oats, dry$/ }).click();
  await first.getByRole("button", { name: /^Add .*Banana$/ }).click();
  await notice(first, "Banana added to breakfast.");
  await press("Done").click();
  await slot("Breakfast").getByRole("button", { name: "Save as meal" }).click();
  await first.getByLabel("Name of this meal").fill("Oat bowl");
  await press("Save meal").click();
  await slot("Breakfast").getByText("Saved as “Oat bowl”").waitFor();

  // The saved meal leads the list, and its amounts can be changed for good.
  await press("Next day").click();
  await press("Add food to breakfast").click();
  await first.getByRole("heading", { name: "Plan food" }).waitFor();
  await first.getByRole("button", { name: /^Oat bowl/ }).click();
  await press("Edit").click();
  await first.getByLabel("Oats, dry, grams").fill("50");
  await press("Save changes").click();
  await notice(first, "Meal updated.");
  await press("Plan Oat bowl").click();
  await notice(first, "Planned for breakfast tomorrow.");
  await press("Done").click();
  await slot("Breakfast").getByText("Planned · 2 foods").waitFor();
  // Nothing can be eaten ahead of its day.
  assert.equal(await first.locator(".plan-tick").count(), 0);

  await press("Previous day").click();
  await press("Add food to dinner").click();
  await press("Planned").click();
  await first.getByLabel("Search foods").fill("shakshuka");
  await first.getByRole("button", { name: /^Plan Shakshuka/ }).click();
  await notice(first, "Planned for dinner.");
  // A meal of which only the calories are known can be planned as well.
  await first.getByLabel("Search foods").fill("");
  await first.getByText("Enter a whole meal or only calories").click();
  await first.getByLabel("What will you eat?").fill("Café cake");
  await first.getByLabel("Energy (kcal)").fill("60");
  await press("Plan meal").click();
  await first.getByText("Dinner").first().waitFor();
  await notice(first, "Planned for dinner.");
  await press("Done").click();
  await slot("Dinner").getByText("Café cake").click();
  await press("Remove Café cake from the plan").click();
  await notice(first, "Removed from your plan.");
  const day = slot("Day");
  await day.getByText("After your plan:").waitFor();
  const left = async () =>
    Number(
      (await day.locator(".plan-left strong").first().innerText()).replace(
        /\D/g,
        "",
      ),
    );
  const before = await left();
  await first.locator(".snack-ideas .food-add").first().click();
  await notice(first, "Planned for snacks.");
  assert.ok((await left()) < before);
  await slot("Snacks").locator(".food-open").click();
  await first.getByRole("button", { name: /^Remove .* from the plan/ }).click();
  await notice(first, "Removed from your plan.");
  const big = await day.locator(".big").innerText();
  await slot("Dinner").locator(".plan-tick").click();
  await notice(first, "Eaten and added to your day.");
  assert.notEqual(await day.locator(".big").innerText(), big);
  assert.equal(await first.locator(".plan-tick").count(), 0);
  await slot("Dinner").getByText("Shakshuka").first().waitFor();

  await signIn(second, sam);
  await openTab(second, "Nutrition");
  await second.getByRole("button", { name: "Next day" }).click();
  assert.equal(await second.getByText("Oat bowl").count(), 0);
  assert.deepEqual(problems, []);
});

test("a cheat day is taken once, undone and kept private", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await openTab(first, "Nutrition");
  const row = first.getByRole("region", { name: "Cheat day" });
  await row.getByRole("button", { name: "Use today" }).click();
  await notice(first, "Enjoy your cheat day!");
  await row.getByText("Today is your cheat day").waitFor();
  await row.getByRole("button", { name: "Undo" }).click();
  await notice(first, "Cheat day saved for later.");
  await row.getByRole("button", { name: "Use today" }).click();
  await first.reload();
  await row.getByText("Today is your cheat day").waitFor();
  await signIn(second, sam);
  await openTab(second, "Nutrition");
  await second.getByText("Cheat day still open").waitFor();
  assert.deepEqual(problems, []);
});

test("an activity typed without a connection is kept until it is saved", async (t) => {
  const { phone, problems } = await startCouple(t);
  const page = await phone();
  await signIn(page, alex);
  await openTab(page, "Activity");
  await page.getByText("Add a past activity").click();
  const form = page.locator('[data-form="workout"]');
  await form.getByLabel("Duration in minutes").fill("23");
  await form.getByLabel("Note (optional)").fill("Typed on a train");

  await page.context().setOffline(true);
  await page.getByRole("heading", { name: "You're offline" }).waitFor();
  await page.getByText("Your unsaved entry is kept.").waitFor();
  await page.context().setOffline(false);

  await notice(page, "Your unsaved entry is still here.");
  assert.equal(await form.getByLabel("Duration in minutes").inputValue(), "23");
  await form.getByRole("button", { name: "Save activity" }).click();
  await notice(page, "Activity saved!");
  await openProfile(page);
  await page
    .locator('[data-section="Your activities"]')
    .getByRole("link", { name: /23 min/ })
    .click();
  await page.getByText("Typed on a train").waitFor();
  assert.deepEqual(problems, []);
});

test("recipes follow a person's own meals and stay private", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await openTab(first, "Nutrition");
  const page = (name) =>
    first
      .getByRole("group", { name: "Nutrition pages" })
      .getByRole("button", { name, exact: true });
  await page("Recipes").click();
  await first.getByText("A mix to start with.").waitFor();

  await first.getByText("Ingredients you like", { exact: true }).click();
  const likes = first.locator('[data-form="food-likes"]');
  await likes.getByLabel("Tofu").check();
  await likes.getByRole("button", { name: "Save ingredients" }).click();
  await notice(first, "Saved.");
  await first.getByText("1 chosen").waitFor();
  await first
    .locator('[data-entry^="idea:"]')
    .first()
    .getByText("You like tofu")
    .waitFor();
  // A dislike wins over everything else, and oat flour is not the same as oats.
  await first.getByText("Ingredients you don’t like", { exact: true }).click();
  const dislikes = first.locator('[data-form="food-dislikes"]');
  await dislikes.getByLabel("Oats", { exact: true }).check();
  await dislikes.getByLabel("Garlic").check();
  await dislikes.getByRole("button", { name: "Save ingredients" }).click();
  await first.getByText("2 chosen").waitFor();
  await first.getByRole("button", { name: "Breakfast", exact: true }).click();
  for (const more = first.getByRole("button", { name: "Show more" }); ; ) {
    if (!(await more.count())) break;
    await more.click();
  }
  const ideas = await first
    .locator('[data-entry^="idea:"]')
    .evaluateAll((list) => list.map((entry) => entry.dataset.entry));
  assert.ok(ideas.includes("idea:banana-pancakes"));
  assert.ok(!ideas.includes("idea:overnight-oats"));
  assert.ok(!ideas.includes("idea:turkish-eggs"));
  await first.getByText("What you eat", { exact: true }).click();
  await first.getByLabel("Diet").selectOption("vegetarian");
  await first.getByRole("button", { name: "Save", exact: true }).click();
  await notice(first, "Saved.");
  await first.getByRole("button", { name: "Meals", exact: true }).click();
  const idea = first.locator('[data-entry^="idea:"]').first();
  const title = await idea.locator("strong").first().innerText();
  await idea.locator("summary").click();
  await idea.locator(".recipe-photo").scrollIntoViewIfNeeded();
  await idea.getByText("Similar dish. Photo:").waitFor();
  // Both photos have to arrive, the small one of the list and the large one.
  for (const [photo, width] of [
    [".recipe-thumb", 160],
    [".recipe-photo img", 800],
  ])
    assert.equal(
      await idea.locator(photo).evaluate(async (image) => {
        await image.decode();
        return image.naturalWidth;
      }),
      width,
    );
  await idea.getByRole("button", { name: "I like this" }).click();
  await notice(first, "You will see more like this.");
  // The recipe stays where it is, open, and is listed as liked.
  assert.equal(await idea.locator("strong").first().innerText(), title);
  await first
    .locator('[data-section="Recipes you like"]')
    .getByText(title)
    .waitFor();

  await idea.getByRole("button", { name: "I ate this" }).click();
  await notice(first, `${title} added to`);
  const cooked = first.locator(".slot details[open]");
  assert.equal(await cooked.locator("strong").first().innerText(), title);
  await cooked.getByText("Only you").waitFor();
  await page("Recipes").click();
  await first
    .getByText(/You (often eat|recently had)/)
    .first()
    .waitFor();

  await signIn(second, sam);
  await openTab(second, "Nutrition");
  await second.getByRole("button", { name: "Recipes", exact: true }).click();
  await second.getByText("A mix to start with.").waitFor();
  assert.equal(
    await second.locator('[data-section="Recipes you like"]').count(),
    0,
  );
  assert.deepEqual(problems, []);
});

test("a profile picture replaces the initial for both people", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await signIn(second, sam);
  await first
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Profile" })
    .click();
  const editor = first.getByRole("dialog", { name: "Profile picture" });
  await first
    .getByLabel("Add your profile picture")
    .setInputFiles(new URL("../../web/icon-512.png", import.meta.url).pathname);
  await editor.waitFor();
  const canvas = editor.locator("canvas");
  const pixels = () => canvas.evaluate((el) => el.toDataURL());
  const whole = await pixels();
  await editor.getByLabel("Zoom").fill("2");
  const zoomed = await pixels();
  assert.notEqual(zoomed, whole);
  await canvas.press("ArrowRight");
  const moved = await pixels();
  assert.notEqual(moved, zoomed);
  const box = await canvas.boundingBox();
  await first.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await first.mouse.down();
  await first.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2);
  await first.mouse.up();
  const dragged = await pixels();
  assert.notEqual(dragged, moved);

  // The chosen part survives a lost connection.
  await first.context().setOffline(true);
  await editor.getByRole("button", { name: "Use picture" }).click();
  await editor.getByText("Your picture is not saved yet.").waitFor();
  assert.equal(await pixels(), dragged);
  await first.context().setOffline(false);
  await first.locator(".profile-card").waitFor();
  await editor.getByRole("button", { name: "Use picture" }).click();
  await notice(first, "Profile picture saved.");
  await editor.waitFor({ state: "hidden" });
  await first.locator(".profile-picture img[src^=blob]").waitFor();

  await second.reload();
  await second.locator(".tile .avatar.partner img[src^=blob]").waitFor();

  first.on("dialog", (dialog) => dialog.accept());
  await first.locator("summary", { hasText: "Profile picture" }).click();
  await first.getByRole("button", { name: "Remove picture" }).click();
  await notice(first, "Profile picture removed.");
  assert.equal(await first.locator(".avatar img").count(), 0);
  assert.deepEqual(problems, []);
});

test("a calorie limit is calculated in setup and answers a day over it", async (t) => {
  const { phone, problems } = await startCouple(t);
  const page = await phone();
  await signIn(page, alex);
  await openProfile(page);
  await page.getByText("Setup guide").click();
  await page.getByRole("button", { name: "Open setup again" }).click();
  for (const step of [1, 2]) {
    await page.getByText(`Step ${step} of 5`).waitFor();
    await page.getByRole("button", { name: "Not now" }).click();
  }
  const form = page.locator('[data-form="setup-calories"]');
  await form.getByText("Fill in all fields").waitFor();
  await form.getByLabel("Weight (kg)").fill("80");
  await form.getByLabel("Height (cm)").fill("180");
  await form
    .getByLabel("Year of birth")
    .fill(String(new Date().getFullYear() - 30));
  await form.getByLabel("Sex").selectOption("Male");
  await form.getByLabel("Your usual day").selectOption("Mostly sitting");
  await form.getByLabel("Exercise").selectOption("Rarely");
  await form.getByLabel("0.5 kg").check();
  await form.getByText("1,940").waitFor();
  await form.getByRole("button", { name: "Set limit" }).click();
  await page.getByText("Step 4 of 5").waitFor();
  await page.getByRole("button", { name: "Skip setup" }).click();
  await openTab(page, "Nutrition");
  await page.getByText("goal 1,940").waitFor();

  await page.getByRole("button", { name: "Add food to dinner" }).click();
  await page.getByText("Enter a whole meal").click();
  const meal = page.locator('[data-form="nutrition-post"]');
  await meal.getByLabel("What did you eat?").fill("Pizza");
  await meal.getByLabel("Energy (kcal)").fill("2500");
  await meal.locator('button[type="submit"]').last().click();
  await page.getByText("One day changes little").waitFor();
  await page.getByRole("button", { name: "Show recipe" }).click();
  await main(page)
    .locator('details[open][data-entry^="idea:"]')
    .getByRole("button", { name: "I ate this" })
    .waitFor();
  assert.deepEqual(problems, []);
});

test("a weight that does not follow the plan leads to a chosen change", async (t) => {
  const { phone, problems } = await startCouple(t);
  const page = await phone();
  await signIn(page, alex);
  const ago = (days) => {
    const day = new Date();
    day.setDate(day.getDate() - days);
    return day.toLocaleDateString("sv-SE");
  };
  const plan = {
    sex: "male",
    birthYear: new Date().getFullYear() - 30,
    heightCm: 180,
    day: "sitting",
    exercise: "rarely",
    pace: 0.5,
    kg: 72,
    date: ago(30),
  };
  await page.evaluate(
    async (entries) => {
      const { me, pair } = await (await fetch("/api/dashboard")).json();
      for (const [path, body] of entries) {
        const response = await fetch("/api" + path, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-zwei-actor": me.id,
            "x-zwei-pair": pair.id,
          },
          body: JSON.stringify(body),
        });
        if (!response.ok) throw new Error(`${path}: ${response.status}`);
      }
    },
    [
      ["/calorie-plan", plan],
      ...[20, 17, 11, 9, 4, 2].map((days) => [
        "/weights",
        { kg: 72, date: ago(days) },
      ]),
      ...Array.from({ length: 21 }, (_, i) => [
        "/meal-posts",
        { title: "Food", date: ago(i + 1), energy: 1800, shared: false },
      ]),
    ],
  );
  await page.reload();
  await openTab(page, "Nutrition");
  const card = main(page).locator(".weight-check");
  await card.getByText("You are losing more slowly than planned").waitFor();
  await card.getByRole("button", { name: "Eat 200 kcal less" }).waitFor();
  await card.getByRole("button", { name: "Half and half" }).click();
  await notice(page, "Your new goal is set.");
  await page.getByText("goal 1,730").waitFor();
  assert.equal(await card.count(), 0);
  await openProfile(page);
  await main(page).getByText("100 min", { exact: true }).waitFor();
  assert.deepEqual(problems, []);
});

test("several photos are shared at once, removed and swiped through", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await signIn(second, sam);
  await first.getByRole("button", { name: "Share something" }).click();
  const sheet = first.getByRole("dialog", { name: "Share with Sam" });
  const input = sheet.locator("[data-share-photo]");
  const chosen = sheet.getByRole("img", { name: "Your photo" });
  await input.setInputFiles([icon(512), icon(192), icon(512)]);
  await chosen.nth(2).waitFor();
  await input.setInputFiles(Array(9).fill(icon(192)));
  await sheet.getByText("2 were left out.").waitFor();
  assert.equal(await chosen.count(), 10);
  assert.equal(await input.count(), 0);
  for (let left = 9; left >= 6; left--) {
    await sheet
      .getByRole("button", { name: "Remove photo 1", exact: true })
      .click();
    assert.equal(await chosen.count(), left);
  }
  await sheet.getByLabel("Caption (optional)").fill("Our weekend");
  await sheet.getByRole("button", { name: "Share", exact: true }).click();
  await notice(first, "6 photos shared.");

  await second.reload();
  const shared = post(second, "Our weekend");
  const pictures = shared.locator(".album button");
  await shared.locator("img[src^=blob]").nth(3).waitFor();
  assert.equal(await pictures.count(), 4);
  await shared.getByText("+2").waitFor();

  const viewer = second.getByRole("dialog", { name: "Photos" });
  await pictures.nth(1).tap();
  await viewer.getByText("2 of 6").waitFor();
  await second.keyboard.press("ArrowRight");
  await viewer.getByText("3 of 6").waitFor();
  await viewer.locator("li:nth-child(3) img[src^=blob]").waitFor();
  await viewer.getByRole("button", { name: "Close" }).click();
  await viewer.waitFor({ state: "hidden" });

  // A double tap on a photo is a heart and does not open it, and neither does holding.
  await pictures.first().scrollIntoViewIfNeeded();
  const { x, y } = await pictures.first().boundingBox();
  await second.touchscreen.tap(x + 60, y + 60);
  await second.touchscreen.tap(x + 60, y + 60);
  await shared.getByRole("button", { name: /^Your reaction: ❤️/ }).waitFor();
  await second.waitForTimeout(500);
  assert.equal(await viewer.isVisible(), false);
  assert.deepEqual(problems, []);
});

test("a meal has several photos that can be changed later", async (t) => {
  const { phone, problems } = await startCouple(t);
  const page = await phone();
  await signIn(page, alex);
  await openTab(page, "Nutrition");
  await page.getByRole("button", { name: "Add food to lunch" }).click();
  await page.getByText("Enter a whole meal or only calories").click();
  const form = page.locator('[data-form="nutrition-post"]');
  await form.locator("[data-post-photo]").setInputFiles([icon(512), icon(192)]);
  await form.getByRole("img", { name: "Your photo 2" }).waitFor();
  await form.getByLabel("What did you eat?").fill("Picnic");
  await form.getByRole("button", { name: "Share with Sam" }).click();
  await notice(page, "Shared with Sam.");
  await openTab(page, "Today");
  const picnic = post(page, "Picnic");
  assert.equal(await picnic.locator(".album button").count(), 2);
  await chooseIn(picnic, "Edit");
  await form.getByRole("button", { name: "Remove photo 1" }).click();
  await form.locator("[data-post-photo]").setInputFiles([icon(192), icon(512)]);
  await form.getByRole("img", { name: "Your photo 3" }).waitFor();
  await form.getByRole("button", { name: "Save changes" }).click();
  await notice(page, "Meal updated.");
  await openTab(page, "Today");
  await picnic.locator("img[src^=blob]").nth(2).waitFor();
  assert.equal(await picnic.locator(".album button").count(), 3);
  assert.deepEqual(problems, []);
});

const chooseIn = async (item, name) => {
  await item.getByLabel("Options for your post").click();
  await item.getByRole("button", { name }).click();
};
const icon = (size) =>
  new URL(`../../web/icon-${size}.png`, import.meta.url).pathname;

test("an activity done together is confirmed, edited and illustrated by both", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  for (const page of [first, second])
    page.on("dialog", (dialog) => dialog.accept());
  await signIn(first, alex);
  await signIn(second, sam);
  await chooseIn(post(first, "Running"), "Done together with Sam");
  await notice(first, "Sam is asked to confirm.");

  await second.reload();
  await second.getByText("Alex: Did we do this together?").waitFor();
  await second.getByRole("button", { name: "Yes, add it for me" }).click();
  await notice(second, "Confirmed.");
  const theirs = post(second, "You and Alex");
  assert.equal(await post(second, "Running").count(), 1);
  await theirs.getByLabel("Options for your post").click();
  await theirs
    .locator("[data-workout-photo]")
    .setInputFiles([icon(512), icon(192)]);
  await notice(second, "2 photos added. Alex can see them.");
  await chooseIn(theirs, "Edit");
  const form = second.locator('[data-form="workout-edit"]');
  await form.getByLabel("Note (optional)").fill("On two rivers");
  // Removing a photo keeps what was typed.
  await second.getByRole("button", { name: "Remove photo 2" }).click();
  await notice(second, "Photo removed.");
  await form.getByRole("button", { name: "Save changes" }).click();
  await notice(second, "Activity updated.");

  await first.reload();
  const mine = post(first, "You and Sam");
  await mine.getByText("On two rivers").waitFor();
  await mine.getByLabel("Options for your post").click();
  await mine.locator("[data-workout-photo]").setInputFiles(icon(192));
  await notice(first, "Photo added. Sam can see it.");
  await mine
    .getByRole("button", { name: "Photo 2 of 2 of Running, by Sam" })
    .waitFor();
  await openProfile(first);
  await first.getByRole("link", { name: "See all 3" }).click();
  await first.getByRole("button", { name: "Together" }).click();
  await first.getByText("with Sam").click();
  await first.getByText("You and Sam, together").waitFor();
  await first.getByLabel("Options for this activity").click();
  await first.getByRole("button", { name: "Delete for me" }).click();
  await notice(first, "Activity deleted.");

  await second.reload();
  await post(second, "On two rivers").waitFor();
  assert.equal(await theirs.count(), 0);
  assert.deepEqual(problems, []);
});

test("double tap sends a heart, and holding a post offers every emoji", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  await signIn(first, alex);
  await first.getByRole("button", { name: "Share something" }).click();
  await first.locator("#share").getByLabel("Message").fill("On my way");
  await first.locator("#share").getByRole("button", { name: "Share" }).click();
  await post(first, "On my way").waitFor();

  await signIn(second, sam);
  const shared = post(second, "On my way");
  const text = shared.getByText("On my way");
  const reaction = (emoji) =>
    shared.getByRole("button", { name: `Your reaction: ${emoji}. Change it` });
  const doubleTap = async () => {
    await text.scrollIntoViewIfNeeded();
    const { x, y, height } = await text.boundingBox();
    await second.touchscreen.tap(x + 90, y + height / 2);
    await second.touchscreen.tap(x + 90, y + height / 2);
  };
  const hold = async () => {
    const { x, y } = await text.boundingBox();
    await text.dispatchEvent("pointerdown", {
      isPrimary: true,
      pointerType: "touch",
      button: 0,
      clientX: x + 90,
      clientY: y,
    });
    await second.locator("#reactions[open]").waitFor();
  };
  const saved = () =>
    second.waitForResponse(
      (x) => x.url().endsWith("/api/dashboard") && x.status() === 200,
    );

  let done = saved();
  await doubleTap();
  await reaction("❤️").waitFor();
  await done;
  await second.waitForTimeout(400);
  done = saved();
  await doubleTap();
  await shared.getByRole("button", { name: "React", exact: true }).waitFor();
  await done;

  await hold();
  await second.getByRole("button", { name: "More emojis" }).click();
  await second.getByLabel("Search emojis").fill("strong");
  done = saved();
  await second.getByRole("button", { name: "flexed biceps" }).click();
  await reaction("💪").waitFor();
  await done;
  await first.reload();
  await post(first, "On my way").getByText("💪 Sam reacted").waitFor();

  // Nobody reacts to an own post.
  await post(first, "On my way").getByText("On my way").dblclick();
  assert.equal(await first.locator(".heart-burst").count(), 0);
  assert.deepEqual(problems, []);
});

test("a training plan leads through a workout and learns from it", async (t) => {
  const { phone, problems } = await startCouple(t);
  const [first, second] = [await phone(), await phone()];
  first.on("dialog", (dialog) => dialog.accept());
  await signIn(first, alex);
  await openTab(first, "Plan");
  const plan = first.locator('[data-section="Your training"]');
  await plan.getByText("Create my plan").first().click();
  await plan.getByRole("radio", { name: "2", exact: true }).check();
  await plan.getByRole("radio", { name: "Some experience" }).check();
  await plan.getByRole("checkbox", { name: "Wrists" }).check();
  await plan.getByRole("button", { name: "Create my plan" }).click();
  await notice(first, "Your training plan is ready.");
  await plan.getByText("Week 1 of 6 · 0 of 2 workouts this week").waitFor();
  assert.equal(await plan.getByText(/push-up/i).count(), 0);
  await plan.getByText("Bodyweight squat").click();
  await plan.getByText("Sit back as if").waitFor();

  // Activity starts the same workout.
  await openTab(first, "Activity");
  await first.getByRole("button", { name: "Start workout" }).click();
  const screen = first.locator("#trainer");
  const tap = (name) => screen.getByRole("button", { name }).click();
  await tap("I'm warm");
  await screen.getByRole("heading", { name: "Bodyweight squat" }).waitFor();
  // ZWEI decides how much. The person only says how it feels.
  assert.equal(await screen.locator("input").count(), 0);
  await tap("Too easy");
  await screen.getByText("More for you: 10 reps").waitFor();
  await tap("Set done");
  await screen.getByText("Next: set 2 of 3, 10 reps").waitFor();
  await tap("Too many reps");
  await screen.getByText("Next: set 2 of 3, 8 reps").waitFor();
  await tap("Skip rest");

  // Closing the app in the middle of a workout loses nothing.
  await first.reload();
  await screen.getByText("Set 2 of 3").waitFor();
  await tap("Set done");
  await tap("Skip rest");
  await tap("Set done");
  await screen.getByText("How was this exercise?").waitFor();
  await tap("Too easy");
  await tap("Skip rest");
  const excluded = await screen.getByRole("heading").first().textContent();
  await tap("Never plan this exercise");
  await screen.getByText(`${excluded} will not be planned again.`).waitFor();

  // A held exercise counts down on its own, once for each side.
  const timer = screen.getByRole("button", { name: "Start timer" });
  for (let i = 0; i < 6 && !(await timer.count()); i++)
    await tap("Skip exercise");
  await first.clock.install();
  await timer.click();
  await screen.getByText("Get ready").waitFor();
  await first.clock.runFor(5500);
  await screen.getByText("Hold · first side").waitFor();
  await first.clock.runFor(15500);
  await screen.getByText("Switch sides").waitFor();
  await first.clock.runFor(5500);
  await screen.getByText("Hold · second side").waitFor();
  await first.clock.runFor(15500);
  await screen.getByText("Rest", { exact: true }).waitFor();
  await tap("End");
  await first.clock.resume();

  await screen.getByRole("heading", { name: "Next time" }).waitFor();
  const squat = screen.getByRole("group", { name: /Bodyweight squat/ });
  assert.ok(await squat.getByRole("radio", { name: "Too easy" }).isChecked());
  await screen.getByText("11, 9, 9 reps").waitFor();
  await squat.getByRole("radio", { name: "Too hard" }).check();
  await screen.getByText("10, 8, 8 reps").nth(1).waitFor();
  await screen.getByLabel("Share with Sam").check();
  await tap("Save workout");
  await notice(first, "Activity saved!");
  await screen.waitFor({ state: "hidden" });
  await openTab(first, "Plan");
  await plan.getByText("1 of 2 workouts this week").waitFor();
  await plan.getByRole("heading", { name: "Full body B" }).waitFor();
  await plan.getByText("Exercises you left out").click();
  await plan.getByRole("button", { name: `Plan ${excluded} again` }).click();
  await notice(first, "ZWEI plans this exercise again.");

  // The same plan works in the gym, with machines and weights.
  await plan.getByRole("button", { name: "Gym", exact: true }).click();
  await notice(first, "Your plan is now for the gym.");
  await plan.getByRole("button", { name: "Start workout" }).click();
  await tap("I'm warm");
  await screen.getByRole("heading", { name: "Leg extension" }).waitFor();
  await screen.getByText("Setting up:").waitFor();
  await screen.getByText("reps · 25 kg").waitFor();
  await tap("Too hard");
  await screen.getByText("reps · 20 kg").waitFor();
  await tap("Machine taken?");
  await screen.getByRole("heading", { name: "Dumbbell lunge" }).waitFor();
  await tap("End");
  await tap("Discard");

  await openProfile(first);
  await first
    .locator('[data-section="Your activities"]')
    .getByRole("link", { name: /Strength training/ })
    .first()
    .click();
  await first.getByText("10, 8, 8 reps · Too hard").waitFor();
  // The partner sees the activity, but not what was trained.
  await signIn(second, sam);
  await post(second, "Strength training").first().waitFor();
  assert.equal(await main(second).getByText("squat").count(), 0);
  assert.deepEqual(problems, []);
});
