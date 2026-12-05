#!/usr/bin/env bash
# Drive /mcp with a personal API key minted for the run's own synthetic user (an api step cannot carry the UI session).
# usage: mcp_probe.sh <email> <password> <title>
#   logs in, creates a key, speaks JSON-RPC to /mcp (initialize, tools/list, create_todo, add_note, annotate on the board view, list_todos),
#   then revokes the key and checks that /mcp answers 401 for it and for a wrong key
#   prints {tools, todo_id, todo_title, note, annotation_body, list_has_todo, wrong_status, revoked_status, revoked_error}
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
  -d "$(jq -cn --arg n "QA RUN ${QA_RUN_ID:-run} probe key" '{name:$n}')")"
key="$(jq -r '.key // .token // empty' <<<"$created")"
key_id="$(jq -r '.id // .apiKey.id // empty' <<<"$created")"
[ -n "$key" ] || { echo "no key in create response" >&2; exit 1; }

rpc() { # rpc <key> <json-body>
  curl -sS -X POST "$base/mcp" -H "Authorization: Bearer $1" \
    -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d "$2"
}
# a tool result is JSON text inside result.content[0].text; tolerate an SSE "data:" frame
payload() { sed -e 's/^data: //' | grep -v '^event:' | grep -v '^$' | head -n1; }
call() { # call <tool> <args-json>
  rpc "$key" "$(jq -cn --arg t "$1" --argjson a "$2" '{jsonrpc:"2.0",id:2,method:"tools/call",params:{name:$t,arguments:$a}}')" \
    | payload | jq -c '.result.content[0].text | fromjson'
}

rpc "$key" '{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"qa","version":"1"}}}' >/dev/null
tools="$(rpc "$key" '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | payload | jq -c '[.result.tools[].name] | sort')"

todo="$(call create_todo "$(jq -cn --arg t "$title" '{title:$t}')")"
todo_id="$(jq -r '.id // .todo.id' <<<"$todo")"
call add_note "$(jq -cn --arg i "$todo_id" --arg r "${QA_RUN_ID:-run}" '{todoId:$i,body:("QA RUN " + $r + " note via MCP")}')" >/dev/null
call annotate "$(jq -cn --arg i "$todo_id" '{todoId:$i,view:"board",body:"QA annotation via MCP"}')" >/dev/null
listed="$(call list_todos '{}')"
list_has_todo="$(jq -r --arg i "$todo_id" '[.. | objects | select(.id? == $i)] | length > 0' <<<"$listed")"

todos="$(curl -fsS -b "$jar" "$base/api/todos")"
note="$(jq -r --arg r "QA RUN ${QA_RUN_ID:-run} note via MCP" 'tostring | contains($r)' <<<"$todos")"
annotation_body="$(curl -fsS -b "$jar" "$base/api/annotations?view=board" | jq -r --arg i "$todo_id" '[.[] | select(.todoId == $i)][0].body // ""')"

curl -fsS -b "$jar" -X DELETE "$base/api/keys/$key_id" >/dev/null
unknown_bearer='tdk_wrong'
wrong_status="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$base/mcp" -H "Authorization: Bearer $unknown_bearer" \
  -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')"
revoked_body="$tmp/revoked"
revoked_status="$(curl -sS -o "$revoked_body" -w '%{http_code}' -X POST "$base/mcp" -H "Authorization: Bearer $key" \
  -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')"

jq -cn --argjson tools "$tools" --arg id "$todo_id" --arg title "$title" --arg note "$note" --arg ann "$annotation_body" \
  --arg has "$list_has_todo" --arg ws "$wrong_status" --arg rs "$revoked_status" --arg re "$(jq -r '.error // ""' "$revoked_body")" \
  '{tools:($tools|join(",")),tool_count:($tools|length),todo_id:$id,todo_title:$title,note:$note,annotation_body:$ann,list_has_todo:$has,wrong_status:$ws,revoked_status:$rs,revoked_error:$re}'
