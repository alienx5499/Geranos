#!/bin/zsh
# One unbroken run: 9 forks back to back, 42 min each (first pass + gate re-checks every 15 min).
# Tirion builds with Claude (claude_code, claude-sonnet-5-5); tests in Docker; PRs only on alienx5499 forks.
# MODE=dry for a rehearsal (no PRs). HOURS per repo defaults to 0.6.
N=${0:A:h}
G=$N/../2026-12-17/geranos
MODE=${MODE:-live}; HOURS=${HOURS:-0.7}; RECHECK=${RECHECK:-15}
REPOS=(${=REPOS:-bvaughn/react-error-boundary missive/emoji-mart banga/git-split-diffs less/less.js lokesh/color-thief http-party/http-server pmndrs/react-postprocessing broofa/mime ctrlplusb/easy-peasy})
cd $G
set -a; . ./.env; set +a
export GITHUB_FORK_OWNER=alienx5499
# Claude-only Tirion settings: no local model route exists in this home
export TIRION_HOME=$N/tirion-home
[[ -f $TIRION_HOME/config/user-settings.toml ]] || { echo "missing $TIRION_HOME settings" >&2; exit 1; }
[[ $MODE == live ]] && export GERANOS_LIVE=1 || unset GERANOS_LIVE
mkdir -p $N/logs $N/runs
LOG=$N/logs/night-$MODE.log
echo "=== $(date '+%Y-%m-%d %H:%M:%S %z') night start mode=$MODE hours/repo=$HOURS recheck=${RECHECK}m repos=${#REPOS}" >> $LOG
# Freeze the log and ledger as they are now and anchor their hashes in Bitcoin via OpenTimestamps.
# One proof per repo boundary shows the night log grew over the hours, not all at once at the end.
OTS=$HOME/.local/bin/ots
stamp() {
  [[ $MODE == live && -x $OTS ]] || return 0
  local d=$N/proofs/$(date '+%Y%m%d-%H%M%S')-$1; mkdir -p $d
  /bin/cp -p $LOG $d/; [[ -f $N/ledger-$MODE.jsonl ]] && /bin/cp -p $N/ledger-$MODE.jsonl $d/
  ( $OTS stamp $d/*(.) > $d/stamp.txt 2>&1 & )
}
stamp start
for pair in $REPOS; do
  name=${pair:t}
  echo "=== $(date '+%Y-%m-%d %H:%M:%S %z') start $pair" >> $LOG
  bun run src/cli.ts --$MODE $N/forks/$name --repo $pair --ledger $N/ledger-$MODE.jsonl --runs $N/runs/$name-$MODE \
    --hours $HOURS --recheck-minutes $RECHECK > $N/logs/$name-$MODE.txt 2>&1
  echo "=== $(date '+%Y-%m-%d %H:%M:%S %z') end $pair exit $?" >> $LOG
  stamp $name
done
docker ps -q --filter name=geranos- | xargs -r docker rm -f >/dev/null
echo "=== $(date '+%Y-%m-%d %H:%M:%S %z') night done" >> $LOG
stamp done
