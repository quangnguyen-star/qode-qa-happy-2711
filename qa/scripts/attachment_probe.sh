#!/usr/bin/env bash
# Drive the todo attachment API with this script's own cookie jar (an api step cannot carry the UI session).
# usage: attachment_probe.sh <mode> <email> <password> [n | email_b password_b]
#   fill <n>       top the run's todo up to <n> valid PNG attachments       -> {"status","count"}
#   extra          upload one more PNG (the 4th must be refused with 409)   -> {"status","count"}
#   reject         text/plain upload (415) and spoofed png bytes (400)      -> {"text_status","spoofed_status","count"}
#   cross <b> <pw> user B opens user A's attachment URL (404), A can (200)  -> {"owner_status","owner_type","other_status"}
# Acts only on the todo whose title carries the run's QA_TAG, for the run's own synthetic users.
source "$(dirname "$0")/_common.sh"
require_env
mode="${1:?mode}"; email="${2:?email}"; password="${3:?password}"
base="${QA_BASE_URL%/}"
tag="${QA_TAG:-QA RUN $QA_RUN_ID}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

# a valid 1x1 PNG
printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==' | base64 -d >"$tmp/ok.png"
printf 'this is plain text, not an image' >"$tmp/bad.bin"

login() { # login <jar> <email> <password>
  local code
  code="$(curl -sS -o /dev/null -w '%{http_code}' -c "$1" -X POST "$base/api/auth/login" \
    -H 'Content-Type: application/json' \
    -d "$(jq -cn --arg e "$2" --arg p "$3" '{email:$e,password:$p}')")"
  [ "$code" = 200 ] || die "login as $2 returned $code"
}
upload() { # upload <jar> <todo> <content-type> <file> -> http status
  curl -sS -o /dev/null -w '%{http_code}' -b "$1" -X POST "$base/api/todos/$2/attachments" \
    -H "Content-Type: $3" --data-binary "@$4"
}
todos() { curl -fsS -b "$1" "$base/api/todos"; }
find_todo() { todos "$1" | jq -r --arg t "$tag" '[.[] | select(.title | contains($t))][0].id // empty'; }
count_of() { todos "$1" | jq -r --arg id "$2" '[.[] | select(.id == $id)][0].attachments | length'; }

jar="$tmp/a.jar"
login "$jar" "$email" "$password"
todo="$(find_todo "$jar")"
[ -n "$todo" ] || die "no todo carrying '$tag' for $email"

case "$mode" in
  fill)
    want="${4:?n}"; status=none
    while [ "$(count_of "$jar" "$todo")" -lt "$want" ]; do
      status="$(upload "$jar" "$todo" image/png "$tmp/ok.png")"
      [ "$status" = 201 ] || die "upload returned $status"
    done
    jq -cn --arg s "$status" --arg c "$(count_of "$jar" "$todo")" '{status:$s,count:$c}'
    ;;
  extra)
    status="$(upload "$jar" "$todo" image/png "$tmp/ok.png")"
    jq -cn --arg s "$status" --arg c "$(count_of "$jar" "$todo")" '{status:$s,count:$c}'
    ;;
  reject)
    before="$(count_of "$jar" "$todo")"
    [ "$before" -lt 3 ] || die "todo already full, cannot tell a type rejection from the limit"
    t="$(upload "$jar" "$todo" text/plain "$tmp/bad.bin")"
    s="$(upload "$jar" "$todo" image/png "$tmp/bad.bin")"
    jq -cn --arg t "$t" --arg s "$s" --arg c "$(count_of "$jar" "$todo")" --arg b "$before" \
      '{text_status:$t,spoofed_status:$s,count:$c,unchanged:(($c == $b) | tostring)}'
    ;;
  cross)
    email_b="${4:?email_b}"; password_b="${5:?password_b}"
    [ "$(count_of "$jar" "$todo")" -ge 1 ] || upload "$jar" "$todo" image/png "$tmp/ok.png" >/dev/null
    att="$(todos "$jar" | jq -r --arg id "$todo" '[.[] | select(.id == $id)][0].attachments[0].id')"
    url="$base/api/todos/$todo/attachments/$att"
    owner="$(curl -sS -o /dev/null -b "$jar" -w '%{http_code} %{content_type}' "$url")"
    jar_b="$tmp/b.jar"; login "$jar_b" "$email_b" "$password_b"
    other="$(curl -sS -o /dev/null -b "$jar_b" -w '%{http_code}' "$url")"
    jq -cn --arg o "${owner%% *}" --arg ot "${owner#* }" --arg x "$other" \
      '{owner_status:$o,owner_type:($ot | split(";")[0]),other_status:$x}'
    ;;
  *) die "unknown mode $mode" ;;
esac
