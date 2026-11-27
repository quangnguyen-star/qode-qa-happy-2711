#!/usr/bin/env bash
# Read the signed-in user's todo state with this script's own cookie jar (an api step cannot carry the UI session).
# usage: progress_probe.sh <todos|stats> <email> <password>
#   todos   prints GET /api/todos as returned by the app
#   stats   prints GET /api/todos/stats as returned by the app
# Acts only for the run's own synthetic user, which the scenario signed up through the UI.
set -euo pipefail
mode="${1:?mode}"; email="${2:?email}"; password="${3:?password}"
base="${QA_BASE_URL:?QA_BASE_URL}"; base="${base%/}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
jar="$tmp/jar"

code="$(curl -sS -o /dev/null -w '%{http_code}' -c "$jar" -X POST "$base/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg e "$email" --arg p "$password" '{email:$e,password:$p}')")"
[ "$code" = 200 ] || { echo "login as $email returned $code" >&2; exit 1; }

case "$mode" in
  todos) curl -fsS -b "$jar" "$base/api/todos" ;;
  stats) curl -fsS -b "$jar" "$base/api/todos/stats" ;;
  *) echo "unknown mode $mode" >&2; exit 2 ;;
esac
