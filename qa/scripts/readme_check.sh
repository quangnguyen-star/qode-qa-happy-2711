#!/usr/bin/env bash
# Check that the repo README documents the /mcp connection and the tool list.
# usage: readme_check.sh
#   prints {"mentions_mcp": "yes|no", "mentions_tools": "yes|no"}; reads a file only, touches no data.
set -euo pipefail
readme="$(cd "$(dirname "$0")/../.." && pwd)/README.md"
[ -f "$readme" ] || { echo "README.md not found at $readme" >&2; exit 1; }
mcp=no; tools=no
grep -q '/mcp' "$readme" && mcp=yes
grep -qi 'tools' "$readme" && tools=yes
jq -cn --arg m "$mcp" --arg t "$tools" '{mentions_mcp: $m, mentions_tools: $t}'
