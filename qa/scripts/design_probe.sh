#!/usr/bin/env bash
# Count the run's todos that carry a title, with this script's own cookie jar (an api step cannot carry the UI session).
# usage: design_probe.sh todo-count <email> <password> <title> <wait>
#          prints {"count": <todos with that exact title>}; <wait> is "gone" to poll up to 12 s until the count is 0, else "now"
# Acts only for the run's own synthetic user, which the scenario signed up through the UI.
set -euo pipefail
mode="${1:?mode}"

case "$mode" in
  todo-count)
    email="${2:?email}"; password="${3:?password}"; title="${4:?title}"; wait="${5:-now}"
    base="${QA_BASE_URL:?QA_BASE_URL}"; base="${base%/}"
    tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
    jar="$tmp/jar"
    code="$(curl -sS -o /dev/null -w '%{http_code}' -c "$jar" -X POST "$base/api/auth/login" \
      -H 'Content-Type: application/json' \
      -d "$(jq -cn --arg e "$email" --arg p "$password" '{email:$e,password:$p}')")"
    [ "$code" = 200 ] || { echo "login as $email returned $code" >&2; exit 1; }
    tries=1; [ "$wait" = gone ] && tries=12
    count=0
    for _ in $(seq 1 "$tries"); do
      count="$(curl -fsS -b "$jar" "$base/api/todos" | jq --arg t "$title" '[.[] | select(.title == $t)] | length')"
      [ "$wait" = gone ] && [ "$count" != 0 ] || break
      sleep 1
    done
    jq -cn --argjson n "$count" '{count:$n}'
    ;;
  *) echo "unknown mode $mode" >&2; exit 2 ;;
esac
