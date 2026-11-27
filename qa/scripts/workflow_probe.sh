#!/usr/bin/env bash
# Drive the stage tools on /mcp with a personal API key minted for the run's own synthetic user (an api step cannot carry the UI session).
# usage: workflow_probe.sh <email> <password> <title>
#   logs in, creates a key, calls list_stages, create_todo, move_todo (to Done by name), then revokes the key
#   prints {stages, todo_id, moved_stage, moved_done}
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

created="$(curl -fsS -b "$jar" -X POST "$base/api/keys" -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg n "QA RUN ${QA_RUN_ID:-run} workflow key" '{name:$n}')")"
key="$(jq -r '.key // .token // empty' <<<"$created")"
key_id="$(jq -r '.id // .apiKey.id // empty' <<<"$created")"
[ -n "$key" ] || { echo "no key in create response" >&2; exit 1; }

rpc() {
  curl -sS -X POST "$base/mcp" -H "Authorization: Bearer $key" \
    -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d "$1"
}
payload() { sed -e 's/^data: //' | grep -v '^event:' | grep -v '^$' | head -n1; }
call() { # call <tool> <args-json>
  rpc "$(jq -cn --arg t "$1" --argjson a "$2" '{jsonrpc:"2.0",id:2,method:"tools/call",params:{name:$t,arguments:$a}}')" \
    | payload | jq -c '.result.content[0].text | fromjson'
}

rpc '{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"qa","version":"1"}}}' >/dev/null
stages="$(call list_stages '{}' | jq -r '[.[].name] | join(",")')"
todo="$(call create_todo "$(jq -cn --arg t "$title" '{title:$t}')")"
todo_id="$(jq -r '.id // .todo.id' <<<"$todo")"
call move_todo "$(jq -cn --arg i "$todo_id" '{id:$i,stage:"Done"}')" >/dev/null

row="$(curl -fsS -b "$jar" "$base/api/todos" | jq -c --arg i "$todo_id" '[.[] | select(.id == $i)][0]')"
moved_stage="$(jq -r '.stage.name // ""' <<<"$row")"
moved_done="$(jq -r '((.stage.category == "done") or (.done == true)) | tostring' <<<"$row")"

curl -fsS -b "$jar" -X DELETE "$base/api/keys/$key_id" >/dev/null
jq -cn --arg s "$stages" --arg id "$todo_id" --arg ms "$moved_stage" --arg md "$moved_done" \
  '{stages:$s,todo_id:$id,moved_stage:$ms,moved_done:$md}'
