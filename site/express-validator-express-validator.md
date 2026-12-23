# Upgrade desk, night edition

_2026-12-23, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 20 has been dead 237 days (end of life 2026-04-30).**

Node 14 has been dead 1333 days (end of life 2023-04-30).

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **4** dead pins removed (merged)

Dead pins: 4 planned, 4 changed by the Worker, 4 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

Nothing caught tonight.

## Things I would not trust

Nothing flagged.

## Repos

### express-validator/express-validator: merged

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/ci.yml | 11 | `[14, 16, 18, 20, 22, 24]` | `[24]` | yes |
| .github/workflows/ci.yml | 53 | `20` | `24` | yes |
| .github/workflows/docs.yml | 33 | `20` | `24` | yes |
| package.json | 41 | `>= 14.0.0` | `>= 24` | yes |

- Tests on Node 24: pass 1 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/express-validator/pull/4
- Merge: merged
- Worker passes handed back: 0
- Steps re-run after a kill: 1
- Other files the Worker changed: README.md (installation note now says Node.js 24 or newer instead of 14.); docs/index.md (support note now says Node.js 24+ and links the v24 API docs.)
