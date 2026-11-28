#!/usr/bin/env bash
# Print yesterday's date (UTC) for filling an Expected end that is one day overdue.
# usage: yesterday.sh
#   prints {"date": "YYYY-MM-DD"}
set -euo pipefail
python3 -c 'import datetime,json;print(json.dumps({"date":(datetime.date.today()-datetime.timedelta(days=1)).isoformat()}))'
