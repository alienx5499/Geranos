# Upgrade desk, night edition

_2026-12-23, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 18 has been dead 602 days (end of life 2025-04-30).**

Node 14 has been dead 1333 days (end of life 2023-04-30).

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **3** dead pins removed (merged)

Dead pins: 3 planned, 3 changed by the Worker, 3 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

Nothing caught tonight.

## Things I would not trust

Nothing flagged.

## Repos

### terkelg/prompts: merged

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/test.yml | 16 | `[14.x, 16.x, 18.x, 19.x]` | `[24.x]` | yes |
| package.json | 43 | `^18.11.17` | `^24` | yes |
| package.json | 49 | `>= 14` | `>= 24` | yes |

- Tests on Node 24: pass 1 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/prompts/pull/5
- Merge: merged
- Worker passes handed back: 0
- Steps re-run after a kill: 0
- Other files the Worker changed: package-lock.json (root `devDependencies` and `engines` updated, plus `@types/node` 24.0.0 and `undici-types` 7.8.0 entries so the lock matches `package.json`.)
