const actorKey = "zwei-actor-v1";
const lockKey = "zwei-local-lock-v1";
const inviteKey = "zwei-invite-v1";
export const deviceActorKey = "zwei-device-actor-v1";

function read(storage, key) {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}
function write(storage, key, value) {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {
    // Login remains usable if browser storage is unavailable.
  }
}

export function createSessionBinding(session, device) {
  let locked = read(session, lockKey) === "yes";
  let actor = read(session, actorKey);
  if (!locked && !actor) {
    actor = read(device, deviceActorKey);
    if (actor) write(session, actorKey, actor);
  }
  return {
    actor: () => actor,
    locked: () => locked,
    signIn(id, remember) {
      actor = id;
      locked = false;
      write(session, actorKey, id);
      write(session, lockKey, "no");
      write(device, deviceActorKey, remember ? id : null);
    },
    lock({ clearRemembered = true } = {}) {
      locked = true;
      write(session, lockKey, "yes");
      // A stale tab must never remove the remembered binding of a newer account.
      if (clearRemembered && actor && read(device, deviceActorKey) === actor)
        write(device, deviceActorKey, null);
    },
  };
}

// Keeps the current invitation code on this device, so that it can still be shared
// after the app was closed. It is bound to the account that created it.
export function createInviteKeeper(device) {
  const forget = () => write(device, inviteKey, null);
  return {
    forget,
    keep: (actorId, { code, expiresAt }) =>
      write(device, inviteKey, JSON.stringify({ actorId, code, expiresAt })),
    read(actorId, now = Date.now()) {
      const stored = read(device, inviteKey);
      if (!stored) return null;
      try {
        const { actorId: owner, code, expiresAt } = JSON.parse(stored);
        if (
          owner === actorId &&
          typeof code === "string" &&
          Date.parse(expiresAt) > now
        )
          return { code, expiresAt };
      } catch {
        // An unreadable entry is removed below.
      }
      forget();
      return null;
    },
  };
}
