# Upgrade desk, night edition

_2026-12-23, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 25 has been dead 205 days (end of life 2026-06-01).**

Node 20 has been dead 237 days (end of life 2026-04-30).

## Front page

**1** repo · **0** merged · **1** blocked · **0** nothing to do · **0** unfinished · **0** dead pins removed (merged)

Dead pins: 3 planned, 3 changed by the Worker, 0 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

- xiaolin/react-image-gallery: the Verifier caught a failing test run on pass 1 (no test names found)
- xiaolin/react-image-gallery: the Verifier caught a failing test run on pass 2 (no test names found)
- xiaolin/react-image-gallery: the Verifier caught a failing test run on pass 3 (no test names found)

## Things I would not trust

- xiaolin/react-image-gallery: test pass 1 failed but no test names were found in the output
- xiaolin/react-image-gallery: test pass 2 failed but no test names were found in the output
- xiaolin/react-image-gallery: test pass 3 failed but no test names were found in the output

## Repos

### xiaolin/react-image-gallery: tests failed on the target Node

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/ci.yml | 22 | `"20"` | `"24"` | yes |
| .github/workflows/ci.yml | 41 | `"20"` | `"24"` | yes |
| package.json | 78 | `^25.1.0` | `^24` | yes |

- Tests on Node 24: pass 1 failed (no test names found); pass 2 failed (no test names found); pass 3 failed (no test names found)
- Quality gate: no gate read recorded
- PR: none opened
- Merge: never ran
- Worker passes handed back: 2
- Steps re-run after a kill: 0
- Other files the Worker changed: package-lock.json (lockfile entries for `@types/node` and `undici-types` updated to match the `^24` pin (already in the working tree).)
