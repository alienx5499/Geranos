#!/bin/zsh
# Night 2: one unbroken run over new forks, no slot holding (first pass + gate re-checks every 15 min).
# Tirion builds with Claude (claude_code, claude-sonnet-5-5) and writes every file, the SonarQube scan
# files included; tests in Docker; PRs only on alienx5499 forks.
# KILL names repos where the night is killed with kill -9 mid-edit, then restarted on the same ledger.
setopt monitor pipefail
N=${0:A:h}
G=$N/geranos
MODE=${MODE:-live}; HOURS=${HOURS-0.6}; RECHECK=${RECHECK:-15}
REPOS=(${=REPOS})
KILL=(${=KILL})
cd $G
set -a; . ./.env; set +a
export GITHUB_FORK_OWNER=alienx5499
export TIRION_HOME=$N/tirion-home
[[ -f $TIRION_HOME/config/user-settings.toml ]] || { echo "missing $TIRION_HOME settings" >&2; exit 1; }
[[ $MODE == live ]] && export GERANOS_LIVE=1 || unset GERANOS_LIVE
mkdir -p $N/logs $N/runs
LOG=$N/logs/night-$MODE.log
say() { echo "=== $(date '+%Y-%m-%d %H:%M:%S %z') $*" | tee -a $LOG; }
say "night start mode=$MODE hours/repo=$HOURS recheck=${RECHECK}m repos=${#REPOS} kill=${KILL[*]}"
# Freeze the log and ledger as they are now and anchor their hashes in Bitcoin via OpenTimestamps.
OTS=$HOME/.local/bin/ots
stamp() {
  [[ $MODE == live && -x $OTS ]] || return 0
  local d=$N/proofs/$(date '+%Y%m%d-%H%M%S')-$1; mkdir -p $d
  /bin/cp -p $LOG $d/; [[ -f $N/ledger-$MODE.jsonl ]] && /bin/cp -p $N/ledger-$MODE.jsonl $d/
  ( $OTS stamp $d/*(.) > $d/stamp.txt 2>&1 & )
}
online() {
  until curl -so /dev/null --max-time 15 https://registry.npmjs.org/ && curl -so /dev/null --max-time 15 https://endoflife.date/ && curl -so /dev/null --max-time 15 https://api.github.com/; do
    say "no internet, waiting"; sleep 60
  done
}
merged() { grep -qsrE --include='night-*.log' 'merge#[0-9]+ [A-Za-z]+: done' $1; }
night() { # repo pair, runs dir
  bun run src/cli.ts --$MODE $N/forks/${1:t} --repo $1 --ledger $N/ledger-$MODE.jsonl --runs $2 \
    ${HOURS:+--hours} ${HOURS:+$HOURS} --recheck-minutes $RECHECK 2>&1 | tee -a $N/logs/${1:t}-$MODE.txt
}
pull_plug() { # repo pair, runs dir: start the night, kill -9 its whole process group 10 s into Tirion's first edit
  night $1 $2 & local pgid=$!
  local i
  for ((i = 0; i < 900; i++)); do
    kill -0 -$pgid 2>/dev/null || { say "plug $1: night ended before any edit, no kill"; wait $pgid; return; }
    grep -qsr --include='night-*.log' "edit#1 Worker: started" $2 && pgrep -f 'tirion --prompt' >/dev/null && break
    sleep 1
  done
  if ((i >= 900)); then say "plug $1: no Tirion edit in 15 min, no kill"; wait $pgid; return; fi
  sleep 10
  say "kill -9 -$pgid (whole Geranos process group) during $1 edit#1"
  kill -9 -$pgid; wait $pgid 2>/dev/null
  sleep 2
  local left=$(pgrep -fl 'tirion --prompt' | wc -l | tr -d ' ')
  say "after kill: $left tirion processes left; restarting $1 on the same ledger"
  night $1 $2
}
stamp start
for pair in $REPOS; do
  name=${pair:t}; runs=$N/runs/$name-$MODE
  say "start $pair"
  # an internet drop must not cost a repo: wait for the network, and restart a crashed night on the same ledger
  for try in 1 2 3; do
    online
    if (( try == 1 && ${KILL[(Ie)$pair]} )); then pull_plug $pair $runs; else night $pair $runs; fi
    code=$?
    (( code == 0 )) && break
    say "$pair exit $code on try $try"; sleep 60
  done
  say "end $pair exit $code"
  stamp $name
done
# second round: every repo without a merge gets one more go on the same ledger, without holding a slot
for pair in $REPOS; do
  name=${pair:t}; runs=$N/runs/$name-$MODE
  merged $runs && continue
  say "second round $pair"
  online
  HOURS="" night $pair $runs; code=$?
  merged $runs && say "second round $pair merged" || say "second round $pair not merged, exit $code"
done
stamp second-round
docker ps -q --filter name=geranos- | xargs -r docker rm -f >/dev/null
say "night done"
stamp done
