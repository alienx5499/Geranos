# Upgrade desk, night edition

_2026-12-23, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 20 has been dead 237 days (end of life 2026-04-30).**

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **2** dead pins removed (merged)

Dead pins: 2 planned, 2 changed by the Worker, 2 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

- sindresorhus/ow: the Verifier caught 4 failing tests on pass 1: source/utils/match-shape.ts:73:23  This assertion is unnecessary since it does not change the type of the expression.             @typescript-eslint/no-unnecessary-type-assertion, source/utils/match-shape.ts:126:23  This assertion is unnecessary since it does not change the type of the expression.             @typescript-eslint/no-unnecessary-type-assertion, test/optional.ts:26:6   This assertion is unnecessary since the receiver accepts the original type of the expression.  @typescript-eslint/no-unnecessary-type-assertion, source/predicates/string.ts:104:10  This assertion is unnecessary since the receiver accepts the original type of the expression.  @typescript-eslint/no-unnecessary-type-assertion

## Things I would not trust

Nothing flagged.

## Repos

### sindresorhus/ow: merged

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/main.yml | 14 | `20` | `24` | yes |
| package.json | 26 | `>=20` | `>=24` | yes |

- Tests on Node 24: pass 1 failed (source/utils/match-shape.ts:73:23  This assertion is unnecessary since it does not change the type of the expression.             @typescript-eslint/no-unnecessary-type-assertion, source/utils/match-shape.ts:126:23  This assertion is unnecessary since it does not change the type of the expression.             @typescript-eslint/no-unnecessary-type-assertion, test/optional.ts:26:6   This assertion is unnecessary since the receiver accepts the original type of the expression.  @typescript-eslint/no-unnecessary-type-assertion, source/predicates/string.ts:104:10  This assertion is unnecessary since the receiver accepts the original type of the expression.  @typescript-eslint/no-unnecessary-type-assertion); pass 2 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/ow/pull/1
- Merge: merged
- Worker passes handed back: 1
- Steps re-run after a kill: 0
- Other files the Worker changed: source/predicates/string.ts (dropped the redundant `as unknown as Predicate<S[number]>` cast in `oneOf`.); source/utils/match-shape.ts (dropped the redundant `as BasePredicate` casts after the `isPredicate` type guard, in `partial` and `exact`.); test/optional.ts (replaced `(() => {}) as any as ((() => void) | undefined)` with `() => {}`. The `value` parameter is `unknown`, so the cast did nothing.)
