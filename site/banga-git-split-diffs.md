# Upgrade desk, night edition

_2026-12-19, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 20 has been dead 233 days (end of life 2026-04-30).**

Node 18 has been dead 598 days (end of life 2025-04-30).

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **6** dead pins removed (merged)

Dead pins: 6 planned, 6 changed by the Worker, 6 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

Nothing caught tonight.

## Things I would not trust

- banga/git-split-diffs: the install added 1 package the old lockfile did not have; review them: undici-types

## Repos

### banga/git-split-diffs: merged

| File                          | Line | From                 | To       | Changed |
| ----------------------------- | ---- | -------------------- | -------- | ------- |
| .github/workflows/main.yml    | 12   | `['18', '19', '20']` | `['24']` | yes     |
| .github/workflows/main.yml    | 28   | `20`                 | `24`     | yes     |
| .github/workflows/publish.yml | 16   | `'20.x'`             | `'24.x'` | yes     |
| .node-version                 | 1    | `v18.18.2`           | `v24`    | yes     |
| package.json                  | 20   | `>=18`               | `>=24`   | yes     |
| package.json                  | 53   | `18.16.2`            | `24`     | yes     |

- Tests on Node 24: pass 1 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/git-split-diffs/pull/2
- Merge: merged
- Worker passes handed back: 0
- Steps re-run after a kill: 0
- Other files the Worker changed: README.md (stated minimum Node version changed from 14 to 24.); scripts/build.mjs (esbuild `target` changed from `node18` to `node24`.)
