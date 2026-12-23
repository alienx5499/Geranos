# Upgrade desk, night edition

_2026-12-23, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 18 has been dead 602 days (end of life 2025-04-30).**

Node 16 has been dead 1199 days (end of life 2023-09-11).

Node 14 has been dead 1333 days (end of life 2023-04-30).

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **3** dead pins removed (merged)

Dead pins: 3 planned, 3 changed by the Worker, 3 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

- ianstormtaylor/superstruct: the Verifier caught 2 failing tests on pass 1: test: src/structs/refinements.ts(119,10): error TS2365: Operator '<=' cannot be applied to types 'number' and '(T & number) | (T & Date)'., test: src/structs/refinements.ts(119,26): error TS2365: Operator '<=' cannot be applied to types '(T & number) | (T & Date)' and 'number'.

## Things I would not trust

Nothing flagged.

## Repos

### ianstormtaylor/superstruct: merged

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/ci.yml | 8 | `[16.x, 18.x, 20.x, 22.x]` | `[24.x]` | yes |
| package.json | 19 | `>=14.0.0` | `>=24` | yes |
| package.json | 25 | `^18.7.14` | `^24` | yes |

- Tests on Node 24: pass 1 failed (test: src/structs/refinements.ts(119,10): error TS2365: Operator '<=' cannot be applied to types 'number' and '(T & number) | (T & Date)'., test: src/structs/refinements.ts(119,26): error TS2365: Operator '<=' cannot be applied to types '(T & number) | (T & Date)' and 'number'.); pass 2 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/superstruct/pull/4
- Merge: merged
- Worker passes handed back: 1
- Steps re-run after a kill: 0
- Other files the Worker changed: src/structs/refinements.ts (`size` compares `Number(value)` instead of a `number | Date` value, which fixes the TS2365 error.); tsconfig.json (no reason given)
