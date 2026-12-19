# Upgrade desk, night edition

_2026-12-19, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 16 has been dead 1195 days (end of life 2023-09-11).**

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **1** dead pins removed (merged)

Dead pins: 1 planned, 1 changed by the Worker, 1 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

- missive/emoji-mart: the Verifier caught 6 failing tests on pass 1: install: npm error gyp ERR! node -v v24.24.0, install: npm error gyp ERR! node-gyp -v v12.4.0, install: npm error gyp ERR! $npm_package_name @parcel/watcher, install: npm error gyp ERR! $npm_package_version 2.0.7, install: npm error gyp ERR! not ok, install: npm error A complete log of this run can be found in: /home/node/.npm/\_logs/2026-12-19T08_37_18_473Z-debug-0.log

## Things I would not trust

- missive/emoji-mart: Tirion was allowed 1 request with nobody there to approve: permission: shell · allowed once without asking

## Repos

### missive/emoji-mart: merged

| File          | Line | From      | To   | Changed |
| ------------- | ---- | --------- | ---- | ------- |
| .node-version | 1    | `16.13.0` | `24` | yes     |

- Tests on Node 24: pass 1 failed (install: npm error gyp ERR! node -v v24.24.0, install: npm error gyp ERR! node-gyp -v v12.4.0, install: npm error gyp ERR! $npm_package_name @parcel/watcher, install: npm error gyp ERR! $npm_package_version 2.0.7, install: npm error gyp ERR! not ok, install: npm error A complete log of this run can be found in: /home/node/.npm/\_logs/2026-12-19T08_37_18_473Z-debug-0.log); pass 2 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/emoji-mart/pull/2
- Merge: merged
- Worker passes handed back: 1
- Steps re-run after a kill: 0
- Other files the Worker changed: package.json (added a `resolutions` entry forcing `@parcel/watcher` to ^2.5.1, which has prebuilds and so avoids the Node 24 node-gyp build failure.); yarn.lock (removed the stale `@parcel/watcher@^2.0.0` (2.0.7) entry so yarn re-resolves it to the new version.)
