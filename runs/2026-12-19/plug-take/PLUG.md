# Pull-the-plug test, recorded 2026-12-19 (UTC)

The run was a real dry-run night on a fresh `git clone --depth 1` of bvaughn/react-error-boundary (`.nvmrc` = 18, one dead pin, target Node 24).
The edit step used real Tirion 0.5.0 (Claude, claude-sonnet-5-5) under Omega's supervisor.
GitHub calls were only recorded, never sent. Sonar ran as the stub because SONAR_TOKEN was not loaded.
The ledger and runs dir were fresh, under the scratchpad. TIRION_HOME was a scratch copy of the 6h night's `user-settings.toml`.

## Command (run twice, identical)

```
cd Geranos
TIRION_HOME=<scratch>/tirion-home \
bun run src/cli.ts --dry-run <scratch>/react-error-boundary --repo bvaughn/react-error-boundary \
  --ledger <scratch>/ledger.jsonl --runs <scratch>/runs
```

`plug.sh` is the driver that ran inside the recorder (`script -q -r plug.typescript /bin/bash plug.sh`, 110x32).
It starts the night as its own process group, tails the night log, waits until Tirion has worked for 12 s, then runs `kill -9 -<pgid>`.
After that it runs `pgrep -fl tirion`, restarts the same command and waits for the resume.
It sends Ctrl-C (SIGINT to the group) once the edit or verify step ends.

## Timeline (UTC, from marks.txt and night.log)

| time | event |
|---|---|
| 18:50:07 | night started |
| 18:50:09 | `edit#1 Worker: started` |
| 18:50:21 | `pgrep -fl tirion` shows `91913 tirion --prompt ...` plus its watchdog and `claude -p` children |
| 18:50:21 | `kill -9 -91846` (the night's process group); bash prints `91846 Killed: 9` |
| 18:50:25 | `pgrep -fl tirion` prints nothing: `(nothing: no Tirion left running)` |
| 18:50:25 | same command restarted |
| 18:50:25 | `night: 1 Worker sessions left by a killed run marked failed` |
| 18:50:26 | resume line (below) |
| 18:50:36 | `edit#1 Worker: done, changed .github/workflows/eslint.yml, ... .nvmrc, ...` |
| 18:50:36 | `verify#1 Verifier: started` |
| 18:50:38 | Ctrl-C |
| 18:50:41 | `pgrep -fl tirion`: `(nothing)` |

Resume line, verbatim:

```
2026-12-19T18:50:26Z bvaughn/react-error-boundary resumed run workflow_run_f4a76d51-5755-4a81-a8e0-1fdf163ff3d0: skipped 1 finished step, re-running edit#1
```

The resumed edit finished in 10 s because Tirion reopened the same session (`--session-id` + `--resume-existing`).

## Files

- `plug-terminal.txt`: the terminal output as plain text, ANSI stripped
- `night.log`: the night log for both runs
- `ledger.jsonl`: the ledger (6 lines)
- `marks.txt`: the driver's timestamped markers
- `plug.sh`: the driver
- `take1-night.log`: the first take. Tirion finished the edit in 27 s, before the 30 s kill, so that take resumed with `skipped 2 finished steps, re-running verify#1`.

## Paths

The home folder is written as `~` and the scratch folder as `<scratch>` in every file here. Nothing else was changed from the recording.
