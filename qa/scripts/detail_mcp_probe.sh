#!/usr/bin/env bash
# Drive add_comment, add_note, update_todo and get_todo on /mcp for one of the run's todos, with a personal API key minted for the run's own synthetic user (an api step cannot carry the UI session).
# usage: detail_mcp_probe.sh <write|read> <email> <password> <title>
#   write  posts a comment "<title> comment via mcp", appends the note "<title> note via mcp" and sets priority urgent, all through the MCP tools
#   read   only calls get_todo
#   both print {description, comment_count, first_comment_id, comment_via_claude, activity_kinds, priority_activity_id, priority_via_claude}
#   description is get_todo's note; first_comment_id is the newest comment; activity_kinds is the sorted unique kinds joined by ",";
#   comment_via_claude is "true" when any comment has source claude; priority_via_claude is "true" when the priority_changed entry has source claude
# Acts only for the run's own synthetic user, which the scenario signed up through the UI.
set -euo pipefail
mode="${1:?mode}"; email="${2:?email}"; password="${3:?password}"; title="${4:?title}"
base="${QA_BASE_URL:?QA_BASE_URL}"; base="${base%/}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
jar="$tmp/jar"

code="$(curl -sS -o /dev/null -w '%{http_code}' -c "$jar" -X POST "$base/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg e "$email" --arg p "$password" '{email:$e,password:$p}')")"
[ "$code" = 200 ] || { echo "login as $email returned $code" >&2; exit 1; }

created="$(curl -fsS -b "$jar" -X POST "$base/api/keys" -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg n "QA RUN ${QA_RUN_ID:-run} detail key" '{name:$n}')")"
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
id="$(call list_todos '{}' | jq -r --arg t "$title" '[.[] | select(.title == $t)][0].id')"
[ -n "$id" ] && [ "$id" != null ] || { echo "no todo titled $title" >&2; exit 1; }

if [ "$mode" = write ]; then
  call add_comment "$(jq -cn --arg i "$id" --arg b "$title comment via mcp" '{todoId:$i,body:$b}')" >/dev/null
  call add_note "$(jq -cn --arg i "$id" --arg n "$title note via mcp" '{todoId:$i,body:$n}')" >/dev/null
  call update_todo "$(jq -cn --arg i "$id" '{id:$i,priority:"urgent"}')" >/dev/null
fi

got="$(call get_todo "$(jq -cn --arg i "$id" '{id:$i}')")"
curl -fsS -b "$jar" -X DELETE "$base/api/keys/$key_id" >/dev/null
jq -c '{description: (.note // ""),
        comment_count: ((.comments // []) | length | tostring),
        first_comment_id: ((.comments // [])[0].id // ""),
        comment_via_claude: (((.comments // []) | map(.source == "claude") | any) | tostring),
        activity_kinds: ((.activity // []) | map(.kind) | unique | join(",")),
        priority_activity_id: (((.activity // []) | map(select(.kind == "priority_changed"))[0].id) // ""),
        priority_via_claude: ((((.activity // []) | map(select(.kind == "priority_changed"))[0].source) // "") == "claude" | tostring)}' <<<"$got"
