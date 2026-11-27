#!/usr/bin/env bash
# Read which stage one of the signed-in user's todos sits in, with this script's own cookie jar (an api step cannot carry the UI session).
# usage: stage_probe.sh <email> <password> <title>
#   prints {"stage": <stage name>, "category": <stage category>, "done": "true"|"false"} for the todo with that exact title
# Acts only for the run's own synthetic user, which the scenario signed up through the UI.
set -euo pipefail
email="${1:?email}"; password="${2:?password}"; title="${3:?title}"
base="${QA_BASE_URL:?QA_BASE_URL}"; base="${base%/}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
jar="$tmp/jar"

code="$(curl -sS -o /dev/null -w '%{http_code}' -c "$jar" -X POST "$base/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg e "$email" --arg p "$password" '{email:$e,password:$p}')")"
[ "$code" = 200 ] || { echo "login as $email returned $code" >&2; exit 1; }

curl -fsS -b "$jar" "$base/api/todos" | jq -c --arg t "$title" \
  '[.[] | select(.title == $t)][0] | {stage: (.stage.name // ""), category: (.stage.category // ""), done: (.stage.category == "done" | tostring)}'
