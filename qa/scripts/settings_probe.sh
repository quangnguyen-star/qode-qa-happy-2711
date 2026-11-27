#!/usr/bin/env bash
# Revoke one of the signed-in user's API keys by name, as the session owner would through DELETE /api/keys/:id.
# usage: settings_probe.sh <email> <password> <key name>
#   prints {"revoked": <number of keys revoked>}
# Acts only for the run's own synthetic user, which the scenario signed up through the UI.
set -euo pipefail
email="${1:?email}"; password="${2:?password}"; name="${3:?key name}"
base="${QA_BASE_URL:?QA_BASE_URL}"; base="${base%/}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
jar="$tmp/jar"

code="$(curl -sS -o /dev/null -w '%{http_code}' -c "$jar" -X POST "$base/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg e "$email" --arg p "$password" '{email:$e,password:$p}')")"
[ "$code" = 200 ] || { echo "login as $email returned $code" >&2; exit 1; }

ids="$(curl -fsS -b "$jar" "$base/api/keys" | jq -r --arg n "$name" '.[] | select(.name == $n) | .id')"
count=0
for id in $ids; do
  curl -fsS -b "$jar" -X DELETE "$base/api/keys/$id" >/dev/null
  count=$((count + 1))
done
jq -cn --argjson n "$count" '{revoked:$n}'
