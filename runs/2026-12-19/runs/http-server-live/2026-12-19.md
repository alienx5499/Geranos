# Upgrade desk, night edition

_2026-12-19, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 20 has been dead 233 days (end of life 2026-04-30).**

Node 16 has been dead 1195 days (end of life 2023-09-11).

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **3** dead pins removed (merged)

Dead pins: 3 planned, 3 changed by the Worker, 3 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

- http-party/http-server: the gate caught 1 new issue on pass 1: AaKODej_CHlC6LN3wb8_
- http-party/http-server: gate pass 1 failed on: new_security_rating is 2, limit 1
- http-party/http-server: the gate caught 2 new issues on pass 2: AaKOED39KEsU7_AKrDte, AaKOED39KEsU7_AKrDtf
- http-party/http-server: gate pass 2 failed on: new_security_rating is 3, limit 1

## Things I would not trust

Nothing flagged.

## Repos

### http-party/http-server: merged

| File                          | Line | From                 | To               | Changed |
| ----------------------------- | ---- | -------------------- | ---------------- | ------- |
| .github/workflows/node.js.yml | 20   | `[20.x, 22.x, 24.x]` | `[24.x]`         | yes     |
| Dockerfile                    | 1    | `node:16-alpine`     | `node:24-alpine` | yes     |
| package.json                  | 32   | `>=16.20.2`          | `>=24`           | yes     |

- Tests on Node 24: pass 1 passed; pass 2 passed; pass 3 passed
- Quality gate: pass 1 ERROR (gate status ERROR: 1 failed conditions, 1 new issues): fixed 0, introduced 1 [AaKODej_CHlC6LN3wb8_], unchanged 0; pass 2 ERROR (gate status ERROR: 1 failed conditions, 2 new issues): fixed 1, introduced 2 [AaKOED39KEsU7_AKrDte, AaKOED39KEsU7_AKrDtf], unchanged 0; pass 3 OK: fixed 3, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/http-server/pull/1
- Merge: merged
- Worker passes handed back: 2
- Steps re-run after a kill: 0
