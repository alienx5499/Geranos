# Upgrade desk, night edition

_2026-12-19, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 18 has been dead 598 days (end of life 2025-04-30).**

Node 16 has been dead 1195 days (end of life 2023-09-11).

## Front page

**1** repo · **0** merged · **1** blocked · **0** nothing to do · **0** unfinished · **0** dead pins removed (merged)

Dead pins: 3 planned, 3 changed by the Worker, 0 in merged PRs.

## Blocked by the gate

- broofa/mime: gate status ERROR: 1 failed conditions, 0 new issues

## Caught red-handed

- broofa/mime: gate pass 1 failed on: new_coverage is 0.0, limit 80
- broofa/mime: gate pass 2 failed on: new_coverage is 0.0, limit 80
- broofa/mime: gate pass 3 failed on: new_coverage is 0.0, limit 80
- broofa/mime: gate pass 4 failed on: new_coverage is 0.0, limit 80
- broofa/mime: gate pass 5 failed on: new_coverage is 0.0, limit 80

## Things I would not trust

Nothing flagged.

## Repos

### broofa/mime: blocked by the quality gate

| File                     | Line | From                       | To       | Changed |
| ------------------------ | ---- | -------------------------- | -------- | ------- |
| .github/workflows/ci.yml | 11   | `[18.x, 20.x, 22.x, 24.x]` | `[24.x]` | yes     |
| .nvmrc                   | 1    | `18`                       | `24`     | yes     |
| package.json             | 9    | `>=16`                     | `>=24`   | yes     |

- Tests on Node 24: pass 1 passed; pass 2 passed; pass 3 passed; pass 4 passed; pass 5 passed
- Quality gate: pass 1 ERROR (gate status ERROR: 1 failed conditions, 0 new issues): fixed 0, introduced 0, unchanged 0; pass 2 ERROR (gate status ERROR: 1 failed conditions, 0 new issues): fixed 0, introduced 0, unchanged 0; pass 3 ERROR (gate status ERROR: 1 failed conditions, 0 new issues): fixed 0, introduced 0, unchanged 0; pass 4 ERROR (gate status ERROR: 1 failed conditions, 0 new issues): fixed 0, introduced 0, unchanged 0; pass 5 ERROR (gate status ERROR: 1 failed conditions, 0 new issues): fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/mime/pull/1
- Merge: never ran
- Worker passes handed back: 4
- Steps re-run after a kill: 0
- Other files the Worker changed: test/exports_test.sh (writes the lcov coverage report that SonarQube reads); tsconfig.json (enables `sourceMap` so coverage maps back to the TypeScript sources)
