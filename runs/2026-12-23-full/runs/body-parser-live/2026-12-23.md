# Upgrade desk, night edition

_2026-12-23, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 18 has been dead 602 days (end of life 2025-04-30).**

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **2** dead pins removed (merged)

Dead pins: 2 planned, 2 changed by the Worker, 2 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

Nothing caught tonight.

## Things I would not trust

Nothing flagged.

## Repos

### expressjs/body-parser: merged

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/ci.yml | 43 | `[18.0.0, 18, 19, 20, 21, 22, 23, 24, 25, 26]` | `[24, 25, 26]` | yes |
| package.json | 52 | `>=18` | `>=24` | yes |

- Tests on Node 24: pass 1 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/body-parser/pull/3
- Merge: merged
- Worker passes handed back: 0
- Steps re-run after a kill: 0
