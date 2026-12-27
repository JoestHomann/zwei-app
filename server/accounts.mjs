import { randomBytes } from "node:crypto";
import { fail, validate, text, email } from "./validation.mjs";
import { sha, salt, hashPassword, matching, now, id } from "./primitives.mjs";
export function accounts({
  one,
  run,
  transaction,
  registrationCode,
  production,
}) {
  const startSession = (userId) => {
    run("DELETE FROM sessions WHERE expires_at<=?", now());
    const token = randomBytes(32).toString("hex");
    run(
      "INSERT INTO sessions VALUES (?,?,?)",
      sha(token),
      userId,
      new Date(Date.now() + 30 * 864e5).toISOString(),
    );
    return token;
  };
  function register(body) {
    if (
      (registrationCode && !matching(body.code, registrationCode)) ||
      (production && !registrationCode)
    )
      fail(403, "Registrierung nicht verfügbar oder Code ungültig");
    const name = text(body.name, 80),
      address = email(body.email),
      password = body.password;
    validate(
      typeof password === "string" &&
        password.length >= 12 &&
        password.length <= 128,
      "Passwort: 12–128 Zeichen",
    );
    return transaction(() => {
      if (one("SELECT id FROM users WHERE email=?", address))
        fail(409, "Registrierung nicht möglich");
      const uid = id(),
        s = salt();
      run(
        "INSERT INTO users VALUES (?,?,?,?,?)",
        uid,
        name,
        address,
        s,
        hashPassword(password, s),
      );
      return startSession(uid);
    });
  }
  function login(body) {
    const address = email(body.email),
      password = body.password;
    validate(typeof password === "string" && password.length <= 128);
    const account = one("SELECT * FROM users WHERE email=?", address);
    const hashed = hashPassword(
      password,
      account?.salt ?? "11111111111111111111111111111111",
    );
    if (!account || !matching(hashed, account.hash))
      fail(401, "Anmeldung fehlgeschlagen");
    return transaction(() => startSession(account.id));
  }
  function authenticate(token) {
    if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token))
      fail(401, "Bitte anmelden");
    const account = one(
      "SELECT user_id FROM sessions WHERE digest=? AND expires_at>?",
      sha(token),
      now(),
    );
    if (!account) fail(401, "Bitte anmelden");
    return account.user_id;
  }
  function logout(token) {
    if (typeof token === "string")
      run("DELETE FROM sessions WHERE digest=?", sha(token));
  }

  return { register, login, authenticate, logout };
}
