# Upgrade desk, night edition

_2026-12-23, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 16 has been dead 1199 days (end of life 2023-09-11).**

Node 14 has been dead 1333 days (end of life 2023-04-30).

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **4** dead pins removed (merged)

Dead pins: 4 planned, 4 changed by the Worker, 4 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

- peers/peerjs-server: the Verifier caught 2 failing tests on pass 1: __test__/services/checkBrokenConnections/index.spec.ts, CheckBrokenConnections › should remove client after 1 ping

## Things I would not trust

- peers/peerjs-server: the install added 1 package the old lockfile did not have; review them: undici-types

## Repos

### peers/peerjs-server: merged

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/node.js.yml | 17 | `[16.x, 18.x, 20.x]` | `[24.x]` | yes |
| .github/workflows/prettier.yml | 16 | `16` | `24` | yes |
| package.json | 54 | `>=14` | `>=24` | yes |
| package.json | 98 | `^14.18.33` | `^24` | yes |

- Tests on Node 24: pass 1 failed (__test__/services/checkBrokenConnections/index.spec.ts, CheckBrokenConnections › should remove client after 1 ping); pass 2 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/peerjs-server/pull/2
- Merge: merged
- Worker passes handed back: 1
- Steps re-run after a kill: 0
- Other files the Worker changed: .devcontainer/devcontainer.json (image moved from `typescript-node:0-18` to `typescript-node:1-24-bookworm`.); Dockerfile (base images moved from `node:18.20.8` to `node:24` and `node:24-alpine`.); package-lock.json (kept in line with the `@types/node` `^24` and `engines >=24` pins, with `@types/node` 24.19.5 and its `undici-types` dependency. I couldn't run `npm install` offline to regenerate it, so I checked ...); src/services/checkBrokenConnections/index.ts (the fixed-cadence scheduling fix described above.)
