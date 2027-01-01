#!/bin/sh
# Passes new SSH logins from the system journal to ZWEI, which reports them by email.
# Runs every minute as root through zwei-ssh-watch.timer.
set -eu

state="${STATE_DIRECTORY:?}/since"
until=$(date +%s)
if [ ! -s "$state" ]; then
  # Logins before the setup are not reported.
  echo "$until" > "$state"
fi
since=$(cat "$state")

# Newer versions of OpenSSH log as sshd-session.
entries=$(journalctl --quiet --no-pager --output=short-unix \
  --identifier=sshd --identifier=sshd-session \
  --since="@$since" --until="@$until")
logins=$(printf '%s\n' "$entries" | grep ': Accepted ' || true)

# Without a login, a report once an hour shows that this check still works.
beat="$STATE_DIRECTORY/reported"
if [ -z "$logins" ] && [ -n "$(find "$beat" -mmin -60 2>/dev/null || true)" ]; then
  echo "$until" > "$state"
  exit 0
fi

compose="docker compose --env-file .env.production"
if [ -n "$($compose ps --quiet --status running app)" ]; then
  target="exec -T app"
else
  # A login also has to be reported while the app is stopped.
  target="run --rm --no-deps -T app"
fi
printf '%s\n' "$logins" | $compose $target node scripts/server-watch.mjs ssh

# Only reached after a successful delivery. Otherwise the next run tries again.
echo "$until" > "$state"
touch "$beat"
