# Upgrade desk, night edition

_2026-12-23, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 18 has been dead 602 days (end of life 2025-04-30).**

## Front page

**1** repo · **0** merged · **0** blocked · **0** nothing to do · **1** unfinished · **0** dead pins removed (merged)

Dead pins: 2 planned, 2 changed by the Worker, 0 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

Nothing caught tonight.

## Things I would not trust

- Hexagon/croner: the run stopped before the report; last step recorded: verify#1 failed, because: verify: package-lock.json fetches from npm.jsr.io; only the npm and yarn registries are trusted
- Hexagon/croner: pins were planned but no test run was recorded

## Repos

### Hexagon/croner: unfinished: no report written

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/test.yml | 18 | `[18.x, 20.x, 22.x, 24.x, 26.x]` | `[24.x, 26.x]` | yes |
| package.json | 37 | `>=18.0` | `>=24` | yes |

- Tests on Node 24: no test run recorded
- Quality gate: no gate read recorded
- PR: none opened
- Merge: never ran
- Worker passes handed back: 0
- Steps re-run after a kill: 1
- Stopped because: verify: package-lock.json fetches from npm.jsr.io; only the npm and yarn registries are trusted
- Other files the Worker changed: CONTRIBUTING.md (the setup step said to install Node.js 18 or later; it now says 24.); README.md (the supported Node version said `>=18.0`; it now says `>=24`.)
