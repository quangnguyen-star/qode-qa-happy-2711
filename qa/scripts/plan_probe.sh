#!/usr/bin/env bash
# Read one of the signed-in user's todos with this script's own cookie jar (an api step cannot carry the UI session).
# usage: plan_probe.sh <email> <password> <title>
#   prints {"id", "priority", "subtasks": "<done>/<total>", "done": "true"|"false", "category"} for the todo with that exact title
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

curl -fsS -b "$jar" "$base/api/todos" | jq -c --arg t "$title" '[.[] | select(.title == $t)][0]
  | {id: .id,
     priority: (.priority // ""),
     subtasks: ((.subtasksDone // 0 | tostring) + "/" + (.subtaskCount // 0 | tostring)),
     done: (((.done == true) or (.stage.category == "done")) | tostring),
     category: (.stage.category // "")}'
