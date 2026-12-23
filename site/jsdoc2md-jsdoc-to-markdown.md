# Upgrade desk, night edition

_2026-12-23, target Node 24_

_Built by Tirion with Claude (claude-sonnet-5-5), run by Omega._

**Node 12 has been dead 1698 days (end of life 2022-04-30).**

## Front page

**1** repo · **1** merged · **0** blocked · **0** nothing to do · **0** unfinished · **2** dead pins removed (merged)

Dead pins: 2 planned, 2 changed by the Worker, 2 in merged PRs.

## Blocked by the gate

No repo was blocked by the gate.

## Caught red-handed

- jsdoc2md/jsdoc-to-markdown: the Verifier caught 1 failing test on pass 1: test: sh: 1: 75lb-nature: not found

## Things I would not trust

- jsdoc2md/jsdoc-to-markdown: the install added 55 packages the old lockfile did not have; review them: @75lb/nature, @jridgewell/sourcemap-codec, @rollup/plugin-commonjs, @rollup/plugin-node-resolve, @rollup/pluginutils, @rollup/rollup-android-arm-eabi, @rollup/rollup-android-arm64, @rollup/rollup-android-x64, @rollup/rollup-darwin-arm64, @rollup/rollup-darwin-x64, @rollup/rollup-freebsd-arm64, @rollup/rollup-freebsd-x64, @rollup/rollup-linux-arm-gnueabihf, @rollup/rollup-linux-arm-musleabihf, @rollup/rollup-linux-arm64-gnu, @rollup/rollup-linux-arm64-musl, @rollup/rollup-linux-loong64-gnu, @rollup/rollup-linux-loong64-musl, @rollup/rollup-linux-ppc64-gnu, @rollup/rollup-linux-ppc64-musl, @rollup/rollup-linux-riscv64-gnu, @rollup/rollup-linux-riscv64-musl, @rollup/rollup-linux-s390x-gnu, @rollup/rollup-linux-x64-gnu, @rollup/rollup-linux-x64-musl, @rollup/rollup-openbsd-x64, @rollup/rollup-openharmony-arm64, @rollup/rollup-win32-arm64-msvc, @rollup/rollup-win32-ia32-msvc, @rollup/rollup-win32-x64-gnu, @rollup/rollup-win32-x64-msvc, @types/estree, @types/resolve, ansi-escape-sequences, commondir, deepmerge, es-errors, estree-walker, fdir, fsevents, function-bind, hasown, is-core-module, is-module, is-reference, jsdoc-to-markdown, load-module, magic-string, nature, path-parse, resolve, rollup, supports-preserve-symlinks-flag, test-runner, work

## Repos

### jsdoc2md/jsdoc-to-markdown: merged

| File | Line | From | To | Changed |
| --- | --- | --- | --- | --- |
| .github/workflows/node.js.yml | 19 | `[12, 14, 16, 18, 20, 22, 24]` | `[24]` | yes |
| package.json | 14 | `>=12.17` | `>=24` | yes |

- Tests on Node 24: pass 1 failed (test: sh: 1: 75lb-nature: not found); pass 2 passed
- Quality gate: pass 1 OK: fixed 0, introduced 0, unchanged 0
- PR: https://github.com/alienx5499/jsdoc-to-markdown/pull/2
- Merge: merged
- Worker passes handed back: 1
- Steps re-run after a kill: 0
- Other files the Worker changed: package-lock.json (synced the root entry (`devDependencies` added, `engines` set to `>=24`) to match `package.json`.)
