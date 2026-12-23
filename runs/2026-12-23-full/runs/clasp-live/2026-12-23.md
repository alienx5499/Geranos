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

Nothing caught tonight.

## Things I would not trust

- google/clasp: the install added 7 packages the old lockfile did not have; review them: @biomejs/cli-darwin-arm64, @biomejs/cli-darwin-x64, @biomejs/cli-linux-arm64, @biomejs/cli-linux-arm64-musl, @biomejs/cli-linux-x64-musl, @biomejs/cli-win32-arm64, @biomejs/cli-win32-x64

## Repos

### google/clasp: merged

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/ci.yaml | 16 | `[20]` | `[24]` | yes |
| package.json | 9 | ` >=20.0.0` | `>=24` | yes |

- Tests on Node 24: pass 1 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/clasp/pull/3
- Merge: merged
- Worker passes handed back: 0
- Steps re-run after a kill: 1
- Other files the Worker changed: package-lock.json (mirrored the root `engines.node` change from `package.json` (`" >=24"`) so the lockfile matches the manifest.)
