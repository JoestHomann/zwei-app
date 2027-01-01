import { randomBytes } from "node:crypto";
import { fail, validate, text, email } from "./validation.mjs";
import { sha, salt, hashPassword, matching, now, id } from "./primitives.mjs";
export const sessionDays = 30;
const sessionEnd = (days = sessionDays) =>
  new Date(Date.now() + days * 864e5).toISOString();
const tokenPattern = /^[0-9a-f]{64}$/;
const dummySalt = "11111111111111111111111111111111";
const validPassword = (password) =>
  validate(
    typeof password === "string" &&
      password.length >= 12 &&
      password.length <= 128,
    "Password: 12–128 characters",
  );
const validLoginPassword = (password) =>
  validate(typeof password === "string" && password.length <= 128);
const invalidLink = () =>
  fail(400, "This link is invalid or expired. Please request a new one.");
export function accounts({
  one,
  run,
  transaction,
  registrationCode,
  production,
  signIns,
}) {
  const startSession = (account, client) => {
    run("DELETE FROM sessions WHERE expires_at<=?", now());
    const token = randomBytes(32).toString("hex");
    run(
      "INSERT INTO sessions VALUES (?,?,?)",
      sha(token),
      account.id,
      sessionEnd(),
    );
    return { token, ...signIns.add(account, token, client) };
  };
  function issueToken(account, purpose) {
    const time = Date.now();
    const hourlyCutoff = new Date(time - 3600000).toISOString();
    const issuedAt = new Date(time).toISOString();
    // Keep expired tokens through the rate-limit window; older rows can be removed.
    run(
      "DELETE FROM account_tokens WHERE expires_at<=? AND issued_at<=?",
      issuedAt,
      hourlyCutoff,
    );
    const recent = one(
      "SELECT COUNT(*) AS count,MAX(issued_at) AS latest FROM account_tokens WHERE user_id=? AND purpose=? AND issued_at>?",
      account.id,
      purpose,
      hourlyCutoff,
    );
    if (
      recent.count >= 3 ||
      (recent.latest && Date.parse(recent.latest) > time - 60000)
    )
      return null;
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(
      time + (purpose === "verify" ? 86400000 : 1800000),
    ).toISOString();
    run(
      "INSERT INTO account_tokens(digest,user_id,purpose,issued_at,expires_at) VALUES(?,?,?,?,?)",
      sha(token),
      account.id,
      purpose,
      issuedAt,
      expiresAt,
    );
    return { to: account.email, purpose, token };
  }
  function accountForLink(token, purpose) {
    if (typeof token !== "string" || !tokenPattern.test(token)) return null;
    return one(
      "SELECT u.id,u.email,u.salt,u.hash,u.email_verified_at FROM account_tokens t JOIN users u ON u.id=t.user_id WHERE t.digest=? AND t.purpose=? AND t.expires_at>?",
      sha(token),
      purpose,
      now(),
    );
  }
  function register(body) {
    if (
      (registrationCode && !matching(body.code, registrationCode)) ||
      (production && !registrationCode)
    )
      fail(403, "Registration is unavailable or the access code is invalid");
    const name = text(body.name, 80),
      address = email(body.email),
      password = body.password;
    validPassword(password);
    const s = salt();
    const hash = hashPassword(password, s);
    return transaction(() => {
      if (one("SELECT id FROM users WHERE email=?", address)) return null;
      const uid = id();
      run(
        "INSERT INTO users(id,name,email,salt,hash) VALUES (?,?,?,?,?)",
        uid,
        name,
        address,
        s,
        hash,
      );
      run(
        "INSERT INTO profile_preferences(user_id,setup_complete) VALUES(?,0)",
        uid,
      );
      return issueToken({ id: uid, email: address }, "verify");
    });
  }
  function login(body, client) {
    const address = email(body.email),
      password = body.password;
    validLoginPassword(password);
    const account = one("SELECT * FROM users WHERE email=?", address);
    const hashed = hashPassword(password, account?.salt ?? dummySalt);
    if (!account || !matching(hashed, account.hash))
      fail(401, "Sign-in failed");
    return transaction(() =>
      account.email_verified_at
        ? startSession(account, client)
        : {
            verificationRequired: true,
            delivery: issueToken(account, "verify"),
          },
    );
  }
  function verifyEmail(body) {
    validLoginPassword(body.password);
    return transaction(() => {
      const account = accountForLink(body.token, "verify");
      const hashed = hashPassword(body.password, account?.salt ?? dummySalt);
      if (
        !account ||
        account.email_verified_at ||
        !matching(hashed, account.hash)
      )
        fail(
          400,
          "The link or password is invalid. Check your details or request a new link.",
        );
      run("UPDATE users SET email_verified_at=? WHERE id=?", now(), account.id);
      run("DELETE FROM account_tokens WHERE user_id=?", account.id);
      run("DELETE FROM sessions WHERE user_id=?", account.id);
    });
  }
  function requestRecovery(body) {
    const address = email(body.email);
    return transaction(() => {
      const account = one(
        "SELECT id,email FROM users WHERE email=? AND email_verified_at IS NOT NULL",
        address,
      );
      return account ? issueToken(account, "reset") : null;
    });
  }
  function resetPassword(body) {
    validPassword(body.password);
    validate(
      body.password === body.passwordConfirmation,
      "The passwords do not match.",
    );
    return transaction(() => {
      const account = accountForLink(body.token, "reset");
      if (!account?.email_verified_at) invalidLink();
      const s = salt();
      run(
        "UPDATE users SET salt=?,hash=? WHERE id=?",
        s,
        hashPassword(body.password, s),
        account.id,
      );
      run("DELETE FROM account_tokens WHERE user_id=?", account.id);
      run("DELETE FROM sessions WHERE user_id=?", account.id);
      run("DELETE FROM import_tokens WHERE user_id=?", account.id);
      signIns.forgetDevices(account.id);
      return { to: account.email, purpose: "password-changed" };
    });
  }
  function authenticate(token) {
    if (typeof token !== "string" || !tokenPattern.test(token))
      fail(401, "Please sign in");
    const account = one(
      "SELECT s.user_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.digest=? AND s.expires_at>? AND u.email_verified_at IS NOT NULL",
      sha(token),
      now(),
    );
    if (!account) fail(401, "Please sign in");
    return account.user_id;
  }
  // A session in use does not end. It is extended at most once a day, and the answer
  // says whether the cookie has to be sent again.
  function renewSession(token) {
    return (
      run(
        "UPDATE sessions SET expires_at=? WHERE digest=? AND expires_at>? AND expires_at<?",
        sessionEnd(),
        sha(token),
        now(),
        sessionEnd(sessionDays - 1),
      ).changes > 0
    );
  }
  function logout(token) {
    if (typeof token === "string")
      run("DELETE FROM sessions WHERE digest=?", sha(token));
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
  };
}
