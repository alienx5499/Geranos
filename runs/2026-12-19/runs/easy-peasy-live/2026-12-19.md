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

Nothing flagged.

## Repos

### ctrlplusb/easy-peasy: merged

| File                                     | Line | From      | To     | Changed |
| ---------------------------------------- | ---- | --------- | ------ | ------- |
| .nvmrc                                   | 1    | `18`      | `24`   | yes     |
| examples/nextjs-todo/package.json        | 18   | `18.7.18` | `24`   | yes     |
| examples/react-native-todo/.node-version | 1    | `18`      | `24`   | yes     |
| package.json                             | 72   | `>=18`    | `>=24` | yes     |

- Tests on Node 24: pass 1 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/easy-peasy/pull/1
- Merge: merged
- Worker passes handed back: 0
- Steps re-run after a kill: 0
- Other files the Worker changed: .babelrc.js (the Babel test target was `node: 18`, so I set it to `24`.); CONTRIBUTING.md (the setup text said "Node >= 18", so I changed it to "Node >= 24".)
