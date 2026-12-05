#!/usr/bin/env bash
# Drive the MCP parity tools on /mcp with a personal API key minted for the run's own synthetic user (an api step cannot carry the UI session).
# usage: mcp_parity_probe.sh <mode> <email> <password> <prefix>
#   seed         create_todo "<prefix> todo"; prints {todo_id}
#   lists-a      create_list "<prefix> list", rename_list to "<prefix> renamed", create_todo "<prefix> todo", move_todo_to_list into it,
#                add_tag "<prefix, spaces removed, lower-case>tag", then list_lists / list_tags / list_todos {tags} / list_todos {q}
#                prints {list_id, todo_id, owned_has_renamed, shared_is_array, list_of_todo, tag_listed, tag_filtered, search_found}
#   lists-b      remove_tag, move_todo_to_list with listId null, delete_list, rename_list on a list that is not mine
#                prints {tag_left, todo_list_cleared, delete_result, list_gone, foreign_list_status, foreign_list_error}
#   attach-a     add_attachment (PNG) to the todo, list_attachments, GET the downloadUrl
#                prints {todo_id, attach_count, name, size, content_type, expires_at, link_shape, download_status, download_type, download_same_bytes}
#   attach-b     delete_attachment, update_todo startDate/dueDate/effortHours, get_todo, get_progress vs GET /api/todos/stats
#                prints {delete_result, attach_left, effort_hours, start_date, due_date, progress_matches}
#   workflow     create_stage, update_stage, set_allowed_moves, move_todo into the stage, delete_stage with moveTo,
#                update_annotation, list_annotations, delete_annotation, delete_todo
#                prints {stage_listed, stage_renamed, allowed_next_empty, stage_after_delete, delete_stage_result, moved_todo_stage_ok,
#                        annotation_listed, annotation_body, annotation_source, annotation_delete_result, annotations_left, delete_todo_result, todo_left}
#   errors       update_todo with effortHours -3, get_todo with an id that is not mine, bad key, revoked key, tools/list contents
#                prints {bad_status, bad_field, bad_error, foreign_status, activity_via_claude, forbidden_tools, missing_tools, tools_have_params, bad_key_http, revoked_http}
# Acts only for the run's own synthetic user, which the scenario signed up through the UI.
set -euo pipefail
mode="${1:?mode}"; email="${2:?email}"; password="${3:?password}"; prefix="${4:?prefix}"
base="${QA_BASE_URL:?QA_BASE_URL}"; base="${base%/}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
jar="$tmp/jar"
png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
tag="$(tr -d ' ' <<<"$prefix" | tr '[:upper:]' '[:lower:]')tag"
nobody='00000000-0000-0000-0000-000000000000'

code="$(curl -sS -o /dev/null -w '%{http_code}' -c "$jar" -X POST "$base/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg e "$email" --arg p "$password" '{email:$e,password:$p}')")"
[ "$code" = 200 ] || { echo "login as $email returned $code" >&2; exit 1; }

created="$(curl -fsS -b "$jar" -X POST "$base/api/keys" -H 'Content-Type: application/json' \
  -d "$(jq -cn --arg n "QA RUN ${QA_RUN_ID:-run} parity key" '{name:$n}')")"
key="$(jq -r '.key // empty' <<<"$created")"
key_id="$(jq -r '.id // empty' <<<"$created")"
[ -n "$key" ] || { echo "no key in create response" >&2; exit 1; }

rpc() { # rpc <key> <json-body>
  curl -sS -X POST "$base/mcp" -H "Authorization: Bearer $1" \
    -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d "$2"
}
raw() { # raw <tool> <args-json>: the whole JSON-RPC response
  rpc "$key" "$(jq -cn --arg t "$1" --argjson a "$2" '{jsonrpc:"2.0",id:2,method:"tools/call",params:{name:$t,arguments:$a}}')"
}
call() { raw "$1" "$2" | jq -c '.result.content[0].text | fromjson'; }
todo_id() { call list_todos '{}' | jq -r --arg t "$1" '[.[] | select(.title == $t)][0].id'; }

rpc "$key" '{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"qa","version":"1"}}}' >/dev/null
title="$prefix todo"

case "$mode" in
seed)
  tid="$(call create_todo "$(jq -cn --arg t "$title" '{title:$t}')" | jq -r '.id')"
  jq -cn --arg t "$tid" '{todo_id:$t}'
  ;;
lists-a)
  list_id="$(call create_list "$(jq -cn --arg n "$prefix list" '{name:$n}')" | jq -r '.id')"
  call rename_list "$(jq -cn --arg i "$list_id" --arg n "$prefix renamed" '{id:$i,name:$n}')" >/dev/null
  tid="$(call create_todo "$(jq -cn --arg t "$title" '{title:$t}')" | jq -r '.id')"
  call move_todo_to_list "$(jq -cn --arg i "$tid" --arg l "$list_id" '{todoId:$i,listId:$l}')" >/dev/null
  call add_tag "$(jq -cn --arg i "$tid" --arg g "$tag" '{todoId:$i,tag:$g}')" >/dev/null
  lists="$(call list_lists '{}')"
  owned="$(jq -r --arg n "$prefix renamed" '[.owned[] | select(.name == $n)] | length | tostring' <<<"$lists")"
  shared="$(jq -r '(.shared | type) == "array" | tostring' <<<"$lists")"
  listed="$(call list_tags '{}' | jq -r --arg g "$tag" 'index($g) != null | tostring')"
  filtered="$(call list_todos "$(jq -cn --arg g "$tag" '{tags:[$g]}')" | jq -r 'length | tostring')"
  found="$(call list_todos "$(jq -cn --arg q "$prefix" '{q:$q}')" | jq -r 'length | tostring')"
  mine="$(curl -fsS -b "$jar" "$base/api/todos" | jq -r --arg t "$title" '[.[] | select(.title == $t)][0].listId // ""')"
  jq -cn --arg l "$list_id" --arg t "$tid" --arg o "$owned" --arg s "$shared" --arg m "$mine" --arg g "$listed" --arg f "$filtered" --arg q "$found" \
    '{list_id:$l,todo_id:$t,owned_has_renamed:$o,shared_is_array:$s,list_of_todo:$m,tag_listed:$g,tag_filtered:$f,search_found:$q}'
  ;;
lists-b)
  tid="$(todo_id "$title")"
  call remove_tag "$(jq -cn --arg i "$tid" --arg g "$tag" '{todoId:$i,tag:$g}')" >/dev/null
  left="$(call list_tags '{}' | jq -r --arg g "$tag" '[.[] | select(. == $g)] | length | tostring')"
  call move_todo_to_list "$(jq -cn --arg i "$tid" '{todoId:$i,listId:null}')" >/dev/null
  cleared="$(curl -fsS -b "$jar" "$base/api/todos" | jq -r --arg t "$title" '[.[] | select(.title == $t)][0].listId == null | tostring')"
  list_id="$(call list_lists '{}' | jq -r --arg n "$prefix renamed" '[.owned[] | select(.name == $n)][0].id')"
  deleted="$(call delete_list "$(jq -cn --arg i "$list_id" '{id:$i}')" | jq -r '.deleted | tostring')"
  gone="$(call list_lists '{}' | jq -r --arg n "$prefix renamed" '[.owned[] | select(.name == $n)] | length | tostring')"
  foreign="$(call rename_list "$(jq -cn --arg i "$nobody" '{id:$i,name:"x"}')")"
  jq -cn --arg a "$left" --arg b "$cleared" --arg c "$deleted" --arg d "$gone" --argjson e "$foreign" \
    '{tag_left:$a,todo_list_cleared:$b,delete_result:$c,list_gone:$d,foreign_list_status:($e.status|tostring),foreign_list_error:$e.error}'
  ;;
attach-a)
  tid="$(todo_id "$title")"
  call add_attachment "$(jq -cn --arg i "$tid" --arg d "$png" '{todoId:$i,contentType:"image/png",dataBase64:$d}')" >/dev/null
  listed="$(call list_attachments "$(jq -cn --arg i "$tid" '{todoId:$i}')")"
  url="$(jq -r '.[0].downloadUrl // ""' <<<"$listed")"
  shape=false; case "$url" in *"/api/attachments/dl/"?*) shape=true ;; esac
  dl_status="$(curl -sS -o "$tmp/dl.bin" -w '%{http_code} %{content_type}' "$base/api/attachments/dl/${url##*/}" || true)"
  printf '%s' "$png" | base64 -d >"$tmp/expected.bin"
  same=false; cmp -s "$tmp/dl.bin" "$tmp/expected.bin" && same=true
  jq -cn --arg t "$tid" --argjson l "$listed" --arg s "$shape" --arg d "$dl_status" --arg b "$same" \
    '{todo_id:$t,attach_count:($l|length|tostring),name:($l[0].name//""),size:(($l[0].size//0)|tostring),content_type:($l[0].contentType//""),
      expires_at:($l[0].expiresAt//""),link_shape:$s,download_status:($d|split(" ")[0]),download_type:($d|split(" ")[1]|split(";")[0]),download_same_bytes:$b}'
  ;;
attach-b)
  tid="$(todo_id "$title")"
  aid="$(call list_attachments "$(jq -cn --arg i "$tid" '{todoId:$i}')" | jq -r '.[0].id')"
  deleted="$(call delete_attachment "$(jq -cn --arg i "$tid" --arg a "$aid" '{todoId:$i,attachmentId:$a}')" | jq -r '.deleted | tostring')"
  left="$(call list_attachments "$(jq -cn --arg i "$tid" '{todoId:$i}')" | jq -r 'length | tostring')"
  call update_todo "$(jq -cn --arg i "$tid" '{id:$i,startDate:"2030-01-10",dueDate:"2030-01-20",effortHours:5}')" >/dev/null
  todo="$(call get_todo "$(jq -cn --arg i "$tid" '{id:$i}')")"
  mcp_p="$(call get_progress '{}' | jq -cS .)"
  api_p="$(curl -fsS -b "$jar" "$base/api/todos/stats" | jq -cS .)"
  same=false; [ "$mcp_p" = "$api_p" ] && same=true
  jq -cn --arg a "$deleted" --arg b "$left" --argjson t "$todo" --arg s "$same" \
    '{delete_result:$a,attach_left:$b,effort_hours:($t.effortHours|tostring),start_date:($t.startDate//""),due_date:($t.dueDate//""),progress_matches:$s}'
  ;;
workflow)
  tid="$(todo_id "$title")"
  s1="$(call create_stage "$(jq -cn --arg n "$prefix stage" '{name:$n,color:"#3366ff",category:"in_progress"}')" | jq -r '.id')"
  listed="$(call list_stages '{}' | jq -r --arg n "$prefix stage" '[.[] | select(.name == $n)] | length | tostring')"
  call update_stage "$(jq -cn --arg i "$s1" --arg n "$prefix stage renamed" '{id:$i,name:$n}')" >/dev/null
  renamed="$(call list_stages '{}' | jq -r --arg n "$prefix stage renamed" '[.[] | select(.name == $n)] | length | tostring')"
  call set_allowed_moves "$(jq -cn --arg s "$s1" '{stageId:$s,allowedNext:[]}')" >/dev/null
  empty="$(call list_stages '{}' | jq -r --arg i "$s1" '[.[] | select(.id == $i)][0].allowedNext | (type == "array" and length == 0) | tostring')"
  target="$(call list_stages '{}' | jq -r '[.[] | select(.category == "not_started")][0].id')"
  call move_todo "$(jq -cn --arg i "$tid" --arg s "$s1" '{id:$i,stage:$s}')" >/dev/null
  deleted_stage="$(call delete_stage "$(jq -cn --arg i "$s1" --arg m "$target" '{id:$i,moveTo:$m}')" | jq -r '.deleted | tostring')"
  after="$(call list_stages '{}' | jq -r --arg n "$prefix stage renamed" '[.[] | select(.name == $n)] | length | tostring')"
  moved="$(call get_todo "$(jq -cn --arg i "$tid" '{id:$i}')" | jq -r --arg t "$target" '(.stageId == $t) | tostring')"
  call update_annotation "$(jq -cn --arg i "$tid" --arg b "$prefix annotation" '{todoId:$i,view:"board",body:$b}')" >/dev/null
  ann="$(call list_annotations '{"view":"board"}' | jq -c --arg i "$tid" '[.[] | select(.todoId == $i)]')"
  deleted_ann="$(call delete_annotation "$(jq -cn --arg i "$tid" '{todoId:$i,view:"board"}')" | jq -r '.deleted | tostring')"
  aleft="$(call list_annotations '{"view":"board"}' | jq -r --arg i "$tid" '[.[] | select(.todoId == $i)] | length | tostring')"
  deleted_todo="$(call delete_todo "$(jq -cn --arg i "$tid" '{id:$i}')" | jq -r '.deleted | tostring')"
  tleft="$(call list_todos '{}' | jq -r --arg t "$title" '[.[] | select(.title == $t)] | length | tostring')"
  jq -cn --arg a "$listed" --arg b "$renamed" --arg c "$empty" --arg d "$after" --arg e "$deleted_stage" --arg f "$moved" --argjson n "$ann" \
    --arg g "$deleted_ann" --arg h "$aleft" --arg i "$deleted_todo" --arg j "$tleft" \
    '{stage_listed:$a,stage_renamed:$b,allowed_next_empty:$c,stage_after_delete:$d,delete_stage_result:$e,moved_todo_stage_ok:$f,
      annotation_listed:($n|length|tostring),annotation_body:($n[0].body//""),annotation_source:($n[0].source//""),
      annotation_delete_result:$g,annotations_left:$h,delete_todo_result:$i,todo_left:$j}'
  ;;
errors)
  tid="$(todo_id "$title")"
  bad="$(call update_todo "$(jq -cn --arg i "$tid" '{id:$i,effortHours:-3}')")"
  foreign="$(call get_todo "$(jq -cn --arg i "$nobody" '{id:$i}')")"
  call update_todo "$(jq -cn --arg i "$tid" '{id:$i,priority:"urgent"}')" >/dev/null
  via="$(call get_todo "$(jq -cn --arg i "$tid" '{id:$i}')" | jq -r '[.activity[] | select(.source == "claude")] | length > 0 | tostring')"
  tools="$(rpc "$key" '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')"
  forbidden="$(jq -r '[.result.tools[].name | select(test("signin|signup|login|password|profile|api_key|apikey|share"))] | join(",") | if . == "" then "none" else . end' <<<"$tools")"
  missing="$(jq -r '["list_lists","create_list","rename_list","delete_list","move_todo_to_list","list_tags","add_tag","remove_tag","list_attachments","add_attachment","delete_attachment","get_progress","list_annotations","update_annotation","delete_annotation","create_stage","update_stage","delete_stage","set_allowed_moves","delete_todo"] - [.result.tools[].name] | join(",") | if . == "" then "none" else . end' <<<"$tools")"
  described="$(jq -r '[.result.tools[] | select((.description // "") == "" or (.inputSchema.type != "object"))] | length | tostring' <<<"$tools")"
  unknown_bearer='tdk_qa-wrong-key'
  bad_http="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$base/mcp" -H "Authorization: Bearer $unknown_bearer" \
    -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')"
  curl -fsS -b "$jar" -X DELETE "$base/api/keys/$key_id" >/dev/null
  revoked_http="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$base/mcp" -H "Authorization: Bearer $key" \
    -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')"
  jq -cn --argjson b "$bad" --argjson f "$foreign" --arg v "$via" --arg x "$forbidden" --arg m "$missing" --arg d "$described" --arg h "$bad_http" --arg r "$revoked_http" \
    '{bad_status:($b.status|tostring),bad_field:($b.field//""),bad_error:($b.error//""),foreign_status:($f.status|tostring),activity_via_claude:$v,
      forbidden_tools:$x,missing_tools:$m,tools_without_description:$d,bad_key_http:$h,revoked_http:$r}'
  exit 0
  ;;
*) echo "unknown mode $mode" >&2; exit 1 ;;
esac
curl -fsS -b "$jar" -X DELETE "$base/api/keys/$key_id" >/dev/null
