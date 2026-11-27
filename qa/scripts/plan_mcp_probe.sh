#!/usr/bin/env bash
# Drive the priority, subtask, sort and saved-filter tools on /mcp with a personal API key minted for the run's own synthetic user (an api step cannot carry the UI session).
# usage: plan_mcp_probe.sh <email> <password> <title-prefix>
#   logs in, creates a key, creates two todos (<prefix> alpha, <prefix> beta) and drives update_todo priority, add_subtask,
#   update_subtask, get_todo, list_todos sortBy/sortDir, a saved filter made through /api/saved-filters and list_saved_filters,
#   then deletes the saved filter and revokes the key
#   prints {priority, subtasks, subtask_title, subtask_done, sorted_desc, saved_names, saved_todos}
# Acts only for the run's own synthetic user, which the scenario signed up through the UI.
set -euo pipefail
email="${1:?email}"; password="${2:?password}"; prefix="${3:?title prefix}"
base="${QA_BASE_URL:?QA_BASE_URL}"; base="${base%/}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
jar="$tmp/jar"

code="$(curl -sS -o /dev/null -w '%{http_code}' -c "$jar" -X POST "$base/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg e "$email" --arg p "$password" '{email:$e,password:$p}')")"
[ "$code" = 200 ] || { echo "login as $email returned $code" >&2; exit 1; }

created="$(curl -fsS -b "$jar" -X POST "$base/api/keys" -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg n "QA RUN ${QA_RUN_ID:-run} plan key" '{name:$n}')")"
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
alpha="$(call create_todo "$(jq -cn --arg t "$prefix alpha" '{title:$t}')" | jq -r '.id')"
call create_todo "$(jq -cn --arg t "$prefix beta" '{title:$t}')" >/dev/null

call update_todo "$(jq -cn --arg i "$alpha" '{id:$i,priority:"urgent"}')" >/dev/null
sub_id="$(call add_subtask "$(jq -cn --arg i "$alpha" --arg t "$prefix step" '{todoId:$i,title:$t}')" | jq -r '.id')"
call update_subtask "$(jq -cn --arg i "$alpha" --arg s "$sub_id" '{todoId:$i,subtaskId:$s,done:true}')" >/dev/null

got="$(call get_todo "$(jq -cn --arg i "$alpha" '{id:$i}')")"
priority="$(jq -r '.priority // ""' <<<"$got")"
subtasks="$(jq -r '(.subtasks // []) | length' <<<"$got")"
subtask_title="$(jq -r '.subtasks[0].title // ""' <<<"$got")"
subtask_done="$(jq -r '(.subtasks[0].done // false) | tostring' <<<"$got")"

sorted_desc="$(call list_todos '{"sortBy":"title","sortDir":"desc"}' \
  | jq -r --arg p "$prefix " '[.[] | select(.title | startswith($p)) | .title | ltrimstr($p)] | join(",")')"

filter_name="$prefix urgent only"
filter_id="$(curl -fsS -b "$jar" -X POST "$base/api/saved-filters" -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg n "$filter_name" '{name:$n,tags:[],q:"",priority:["urgent"],stageCategory:[],sortBy:"title",sortDir:"asc"}')" | jq -r '.id')"
saved_names="$(call list_saved_filters '{}' | jq -r --arg p "$prefix " '[.[] | select(.name | startswith($p)) | .name | ltrimstr($p)] | join(",")')"
saved_todos="$(call list_todos "$(jq -cn --arg n "$filter_name" '{savedFilter:$n}')" \
  | jq -r --arg p "$prefix " '[.[] | select(.title | startswith($p)) | .title | ltrimstr($p)] | join(",")')"

curl -fsS -b "$jar" -X DELETE "$base/api/saved-filters/$filter_id" >/dev/null
curl -fsS -b "$jar" -X DELETE "$base/api/keys/$key_id" >/dev/null
jq -cn --arg p "$priority" --arg s "$subtasks" --arg st "$subtask_title" --arg sd "$subtask_done" --arg so "$sorted_desc" --arg sn "$saved_names" --arg sv "$saved_todos" \
  '{priority:$p,subtasks:$s,subtask_title:$st,subtask_done:$sd,sorted_desc:$so,saved_names:$sn,saved_todos:$sv}'
