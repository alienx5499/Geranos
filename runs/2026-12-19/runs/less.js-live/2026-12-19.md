# Upgrade desk, night edition

_2026-12-19, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 18 has been dead 598 days (end of life 2025-04-30).**

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **4** dead pins removed (merged)

Dead pins: 4 planned, 4 changed by the Worker, 4 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

Nothing caught tonight.

## Things I would not trust

- less/less.js: Tirion was allowed 1 request with nobody there to approve: permission: shell · allowed once without asking

## Repos

### less/less.js: merged

| File                       | Line | From   | To     | Changed |
| -------------------------- | ---- | ------ | ------ | ------- |
| .github/workflows/ci.yml   | 31   | `'18'` | `'24'` | yes     |
| .nvmrc                     | 1    | `v18`  | `v24`  | yes     |
| packages/less/package.json | 56   | `>=18` | `>=24` | yes     |
| packages/less/package.json | 85   | `^18`  | `^24`  | yes     |

- Tests on Node 24: pass 1 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/less.js/pull/1
- Merge: merged
- Worker passes handed back: 0
- Steps re-run after a kill: 0
- Other files the Worker changed: pnpm-lock.yaml (`@types/node` ^18 → ^24 (resolved 24.19.2, with `undici-types` 7.24.6) so `--frozen-lockfile` matches the new `package.json`.)
