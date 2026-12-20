#!/bin/bash
# Pull-the-plug driver: start a dry-run night, kill -9 its process group mid-edit, show no Tirion left, restart, watch it resume.
set -m
S=<scratch>/plug
G=$HOME/Developer/WeMakeDevs/hackathons/wemakedevs/nightshift/Geranos
REPO=$S/react-error-boundary LEDGER=$S/ledger.jsonl RUNS=$S/runs
export TIRION_HOME=$S/tirion-home
stty cols 110 rows 32 2>/dev/null
cd "$G" || exit 1
CMD=(bun run src/cli.ts --dry-run "$REPO" --repo bvaughn/react-error-boundary --ledger "$LEDGER" --runs "$RUNS")
mark() { printf '\n\033[1;33m%s\033[0m\n' "$*"; echo "MARK $(date -u +%FT%TZ) $*" >> $S/marks.txt; }
nightlog() { ls "$RUNS"/night-*.log 2>/dev/null | head -1; }
wait_for() { # pattern, timeout seconds
  for ((i = 0; i < $2; i++)); do grep -q "$1" "$(nightlog)" 2>/dev/null && return 0; sleep 1; done; return 1
}

mark "$ ${CMD[*]}"
"${CMD[@]}" & PGID=$!
until [ -n "$(nightlog)" ]; do sleep 0.5; done
tail -n +1 -f "$(nightlog)" & TAIL=$!; disown $TAIL
wait_for "edit#1 Worker: started" 120 || { mark "no edit step in 120 s"; kill -INT -$PGID; exit 1; }
for ((i = 0; i < 30; i++)); do pgrep -f 'tirion --prompt' >/dev/null && break; sleep 1; done
sleep 12
mark "$ pgrep -fl tirion    # Tirion is editing"
pgrep -fl tirion | cut -c1-100
mark "$ kill -9 -$PGID    # pull the plug on the whole night"
kill -9 -$PGID
sleep 4
kill $TAIL 2>/dev/null
mark "$ pgrep -fl tirion"
pgrep -fl tirion || echo "(nothing: no Tirion left running)"
LINES_BEFORE=$(wc -l < "$(nightlog)")

mark "$ ${CMD[*]}    # same ledger, same runs dir"
"${CMD[@]}" & PGID=$!
tail -n +$((LINES_BEFORE + 1)) -f "$(nightlog)" & TAIL=$!; disown $TAIL
wait_for "resumed run" 120 || mark "no resume line in 120 s"
# let it carry on until the edit or verify step ends, at most 3 minutes
for ((i = 0; i < 180; i++)); do
  tail -n +$((LINES_BEFORE + 1)) "$(nightlog)" | grep -Eq "(edit|verify)#[0-9]+ [A-Za-z]+: (done|FAILED)" && break
  sleep 1
done
sleep 2
mark "^C"
kill -INT -$PGID
wait $PGID 2>/dev/null
sleep 3
kill $TAIL 2>/dev/null
mark "$ pgrep -fl tirion"
pgrep -fl tirion || echo "(nothing)"
