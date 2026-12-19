# Upgrade desk, night edition

_2026-12-19, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 20 has been dead 233 days (end of life 2026-04-30).**

Node 18 has been dead 598 days (end of life 2025-04-30).

## Front page

**1** repo · **0** merged · **1** blocked · **0** nothing to do · **0** unfinished · **0** dead pins removed (merged)

Dead pins: 4 planned, 4 changed by the Worker, 0 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

- lokesh/color-thief: the Verifier caught 1 failing test on pass 1: test: Exception during run: Error: Cannot find module '../dist/index.cjs'
- lokesh/color-thief: the Verifier caught 2 failing tests on pass 2: test: Properly caching the binary will fix this error and avoid downloading and unzipping Cypress., test: https://on.cypress.io/not-installed-ci-error
- lokesh/color-thief: the Verifier caught 2 failing tests on pass 3: test: Properly caching the binary will fix this error and avoid downloading and unzipping Cypress., test: https://on.cypress.io/not-installed-ci-error

## Things I would not trust

Nothing flagged.

## Repos

### lokesh/color-thief: tests failed on the target Node

| File                     | Line | From       | To     | Changed |
| ------------------------ | ---- | ---------- | ------ | ------- |
| .github/workflows/ci.yml | 14   | `[18, 20]` | `[24]` | yes     |
| .github/workflows/ci.yml | 32   | `20`       | `24`   | yes     |
| .nvmrc                   | 1    | `18.20.4`  | `24`   | yes     |
| package.json             | 97   | `^20.11.0` | `^24`  | yes     |

- Tests on Node 24: pass 1 failed (test: Exception during run: Error: Cannot find module '../dist/index.cjs'); pass 2 failed (test: Properly caching the binary will fix this error and avoid downloading and unzipping Cypress., test: https://on.cypress.io/not-installed-ci-error); pass 3 failed (test: Properly caching the binary will fix this error and avoid downloading and unzipping Cypress., test: https://on.cypress.io/not-installed-ci-error)
- Quality gate: no gate read recorded
- PR: none opened
- Merge: never ran
- Worker passes handed back: 2
- Steps re-run after a kill: 0
- Other files the Worker changed: .mocharc.yml (already changed before this session. It loads `scripts/ensure-dist.cjs` so Mocha builds `dist/` first.); package-lock.json (`@types/node` ^24 and `undici-types` resolved to match the `package.json` pin.); scripts/ensure-dist.cjs (already added before this session. It builds `dist/` if the bundles are missing.)
