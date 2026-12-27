// Synthetic accounts for the local QA preview. They exist only in its temporary database.
export const testAccounts = [
  { name: "Alex", email: "alex@zwei.test", password: "zwei-preview-alex" },
  { name: "Sam", email: "sam@zwei.test", password: "zwei-preview-sam" },
];

const civilDay = (daysAgo = 0) => {
  const day = new Date();
  day.setDate(day.getDate() - daysAgo);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
};

// Uses the public API, so the accounts pass the same checks as registered ones.
export async function seedTestAccounts({ url, origin, takeMail }) {
  const send = async (path, body, headers = {}) => {
    const response = await fetch(`${url}/api${path}`, {
      method: body ? "POST" : "GET",
      headers: { origin, "content-type": "application/json", ...headers },
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`Seeding ${path}: ${result.error}`);
    return { result, cookie: response.headers.get("set-cookie") };
  };
  const signIn = async ({ name, email, password }) => {
    await send("/register", { name, email, password });
    const token = new URL((await takeMail(email)).link).hash.split("=")[1];
    await send("/verify-email", { token, password });
    const cookie = (await send("/login", { email, password })).cookie.split(
      ";",
    )[0];
    const dashboard = async () =>
      (await send("/dashboard", null, { cookie })).result;
    let context = await dashboard();
    return {
      refresh: async () => (context = await dashboard()),
      post: async (path, body) =>
        (
          await send(path, body, {
            cookie,
            "x-zwei-actor": context.me.id,
            "x-zwei-pair": context.pair?.id ?? "none",
          })
        ).result,
    };
  };
  const [alex, sam] = [
    await signIn(testAccounts[0]),
    await signIn(testAccounts[1]),
  ];
  const { code } = await alex.post("/pair/invite", {});
  await sam.post("/pair/join", { code });
  await Promise.all([alex.refresh(), sam.refresh()]);

  for (const person of [alex, sam])
    await person.post("/profile/setup", { completed: true });
  await alex.post("/pair/goal", {
    goalMinutes: 240,
    goalDays: 4,
    reunionDate: civilDay(-24),
  });
  for (const [person, kind, minutes, daysAgo, shared] of [
    [alex, "Running", 42, 0, true],
    [sam, "Yoga", 30, 1, true],
    [alex, "Strength", 50, 5, true],
    [sam, "Cycling", 65, 8, true],
    [alex, "Walking", 35, 10, false],
  ])
    await person.post("/workouts", {
      kind,
      minutes,
      date: civilDay(daysAgo),
      shared,
    });
  for (const [kg, daysAgo] of [
    [72.4, 21],
    [72.1, 14],
    [71.8, 7],
    [71.6, 0],
  ])
    await alex.post("/weights", { kg, date: civilDay(daysAgo) });
  const soon = new Date(Date.now() + 2 * 86400000);
  soon.setUTCMinutes(0, 0, 0);
  // Proposed by Sam, so Alex can try accepting it.
  await sam.post("/dates", {
    title: "Morning run",
    date: soon.toISOString(),
    minutes: 30,
  });
  await sam.post("/encouragements", { text: "You've got this." });
}
