<h1 align="center">
  <img src="docs/banner.png" alt="Geranos: a pixel-art crane lowering a green container next to the word geranos" width="720">
</h1>

<p align="center"><b>Geranos moves open source repos off dead Node versions overnight, and nothing merges until the project's own tests and a SonarQube quality gate pass.</b></p>

<p align="center">
<a href="https://sonarcloud.io/summary/new_code?id=alienx5499_Geranos"><img src="https://sonarcloud.io/api/project_badges/measure?project=alienx5499_Geranos&metric=alert_status" alt="Quality Gate Status"></a>
<a href="https://sonarcloud.io/summary/new_code?id=alienx5499_Geranos"><img src="https://sonarcloud.io/api/project_badges/measure?project=alienx5499_Geranos&metric=coverage" alt="Coverage"></a>
<a href="https://sonarcloud.io/summary/new_code?id=alienx5499_Geranos"><img src="https://sonarcloud.io/api/project_badges/measure?project=alienx5499_Geranos&metric=sqale_rating" alt="Maintainability Rating"></a>
<a href="https://github.com/alienx5499/Geranos/actions/workflows/ci.yml"><img src="https://github.com/alienx5499/Geranos/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-3fae74?style=flat-square" alt="Apache 2.0 license"></a>
<a href="https://geranos.0xprabal.com"><img src="https://img.shields.io/badge/site-geranos.0xprabal.com-3fae74?style=flat-square" alt="Live site: geranos.0xprabal.com"></a>
<a href="https://youtu.be/H6POpT4Hd7M"><img src="https://img.shields.io/badge/demo_video-2%3A58-red?style=flat-square&logo=youtube&logoColor=white" alt="Demo video, 2 minutes 58 seconds"></a>
</p>

<p align="center"><img src="docs/hero.jpg" alt="A harbour crane on a stone quay at night under a full moon, with shipping containers on a wooden pier" width="100%"></p>

**Geranos is a night crew for one dull chore: moving a repo off a Node version that no longer gets security fixes. An Omega workflow runs six roles per repo. Tirion makes the edit, the repo's own tests run on Node 24 in Docker, and a Warden opens the PR and merges it only when the SonarQube Cloud gate reads OK. It has run on 21 repos and merged a PR on 17 of them, each behind a green SonarQube gate. A trial run on 18 Dec covered 3 more: 1 merged, 2 failed. Six finished runs add up to 26 h 31 min, and Geranos took no input from me between the start and the end of each.**

Built for WeMakeDevs Night Shift.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/built-with-dark.png"><img src="docs/built-with-light.png" alt="Built with Tirion by Sonar, SonarQube Cloud, Omega by Future AGI, Docker, Bun, TypeScript, Biome, GitHub, OpenTimestamps and Vercel" width="820"></picture></p>

- **Site:** https://geranos.0xprabal.com (the morning report of all 21 repos)
- **Repo:** https://github.com/alienx5499/Geranos
- **SonarQube Cloud project:** https://sonarcloud.io/summary/new_code?id=alienx5499_Geranos (quality gate: the built-in Sonar way)
- **Video:** https://youtu.be/H6POpT4Hd7M (2:58)

https://github.com/user-attachments/assets/3a5487cc-9a4d-433f-b453-0cb87f054b1d

Safety: Geranos works only on my forks under [github.com/alienx5499](https://github.com/alienx5499) and never opens a PR upstream.

## At a glance

| What                | Where it is proved                                                                                                                                                                                                                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hours unattended    | 26 h 31 min over 6 finished runs, 36 PRs merged, every one behind a green gate. Three of the runs lasted more than 6 hours in a row: 6 h 18, 6 h 38 and 7 h 13 ([every run](#every-run-added-up))                                                                                                                                                                        |
| Result              | 21 repos: 17 merged, 4 stopped before merge with the reason in the report ([21 repos](#two-nights-21-repos))                                                                                                                                                                                                                                                             |
| Hours you can check | The logs and ledger copies of the 19 Dec run and the 23 Dec night are stamped into Bitcoin: blocks [980775](https://mempool.space/block/980775) to [980806](https://mempool.space/block/980806) for 19 Dec, [981229](https://mempool.space/block/981229) to [981282](https://mempool.space/block/981282) for 23 Dec ([checking the hours](#checking-the-hours-yourself)) |
| The gate has teeth  | http-server went red (`docker:S6471`), red again (`S8543`, `S6505`), then green: Tirion fixed each issue the Warden handed back, and only then did it merge. mime was held back five times ([gate results](#measured-the-gate-held-back-2-of-8-prs))                                                                                                                     |
| Pull the plug       | Six real `kill -9`s on the whole process group during live runs. Geranos was back within 3 seconds and merged all six PRs ([the six kills](#measured-6-real-kills-6-resumes-6-merges))                                                                                                                                                                                   |
| Agent config attack | Planted `CLAUDE.md` and `.claude/` are moved out before each agent pass ([AI Hulud](#ai-hulud-and-why-geranos-quarantines-agent-config))                                                                                                                                                                                                                                 |
| Real repos          | 21 open-source projects, none of them synthetic or toy repos, with 139,799 stars and 661.5 million npm downloads a week ([totals](#real-repos-not-synthetic-data))                                                                                                                                                                                                       |
| Tests               | 786 tests across 72 files, 785 pass, 1 skipped ([tests](#tests))                                                                                                                                                                                                                                                                                                         |

## For judges: 5-minute path

| Criterion                          | Points | The proof to open                                                                                                                                                                                                                                            |
| ---------------------------------- | -----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tirion and SonarQube               |     25 | On http-server the gate failed twice, Tirion fixed the 3 issues it was handed, and the third pass merged: [issue, session and commit for each](#measured-the-gate-held-back-2-of-8-prs)                                                                      |
| Omega                              |     25 | Six roles in one workflow ([`crewWorkflow.ts`](src/application/crewWorkflow.ts)), and a real `kill -9` at 04:44 on 23 Dec. The log says `resumed run workflow_run_c49fa66c-...: skipped 1 finished step, re-running edit#1` ([the night](#the-23-dec-night)) |
| Tools together                     |     20 | Every code edit in a target repo is a Tirion call, and the Warden merges only after it reads `OK` from SonarQube a second time ([`warden.ts`](src/application/warden.ts))                                                                                    |
| Would a real team leave it running |     20 | 26 h 31 min unattended on 24 real repos, 6 of them never merged ([every run](#every-run-added-up)), and a written list of [what went wrong](#what-went-wrong-and-what-i-changed)                                                                             |
| Demo video                         |     10 | [Watch it](https://youtu.be/H6POpT4Hd7M): [Tirion at work](https://youtu.be/H6POpT4Hd7M?t=60), [the gate](https://youtu.be/H6POpT4Hd7M?t=99), [pull the plug](https://youtu.be/H6POpT4Hd7M?t=124), [the morning report](https://youtu.be/H6POpT4Hd7M?t=157)  |

1. Open [`runs/2026-12-19/runs/http-server-live/2026-12-19.md`](runs/2026-12-19/runs/http-server-live/2026-12-19.md). It is the morning report for the repo where the gate failed twice and passed on the third pass. The same report is also a newspaper page, [`2026-12-19.html`](runs/2026-12-19/runs/http-server-live/2026-12-19.html). Download it and open it in a browser; it needs no network.
2. Open [alienx5499/http-server#1](https://github.com/alienx5499/http-server/pull/1). The PR body lists every changed pin, and the Warden's comments show each gate result.
3. Open [alienx5499/mime#1](https://github.com/alienx5499/mime/pull/1). It is still open: the gate failed all 5 passes on new-code coverage, so Geranos did not merge it.
4. Read [`runs/2026-12-19/proofs/20261219-194248-done/night-live.log`](runs/2026-12-19/proofs/20261219-194248-done/night-live.log). It has one start and one end line per repo, from 13:24:37 to 19:42:48 IST.
5. Drop that file and its [`.ots`](runs/2026-12-19/proofs/20261219-194248-done/night-live.log.ots) into the [OpenTimestamps verifier](https://opentimestamps.org). It shows Bitcoin block [980806](https://mempool.space/block/980806).

## Two nights, 21 repos

The 21 are 9 repos from 19 Dec and 12 more from 22 and 23 Dec. Stars and npm downloads for each are in the tables here and under [Real repos](#real-repos-not-synthetic-data).

| Night  | Time (IST)           | Repos | Merged |
| ------ | -------------------- | ----: | -----: |
| 19 Dec | 13:24 to 19:42       |     9 |      7 |
| 23 Dec | 02:56:24 to 10:09:25 |    12 |      9 |

The 19 Dec night is described under [The 19 Dec live run](#the-19-dec-live-run). Two shorter runs on 23 Dec got ow merged too, so 10 of the 12 new repos now have a merged PR. That makes 17 of 21.

### Every run, added up

Six live runs finished on their own. Together they lasted 26 h 31 min and merged 36 PRs, each one after SonarQube returned `OK`. Several repos ran more than once, so there are more PRs than repos.

| Start (IST)  | Length     | Repos | Merged | Log                                             |
| ------------ | ---------- | ----: | -----: | ----------------------------------------------- |
| 18 Dec 22:06 | 5 h 04 min |     6 |      4 | [log](runs/logs/2026-12-18-2206/night-live.log) |
| 19 Dec 13:24 | 6 h 18 min |     9 |      7 | [log](runs/logs/2026-12-19-1324/night-live.log) |
| 22 Dec 16:13 | 6 h 38 min |    12 |      6 | [log](runs/logs/2026-12-22-1613/night-live.log) |
| 23 Dec 02:56 | 7 h 13 min |    12 |      9 | [log](runs/logs/2026-12-23-0256/night-live.log) |
| 23 Dec 14:16 | 1 h 12 min |    12 |      9 | [log](runs/logs/2026-12-23-1416/night-live.log) |
| 23 Dec 17:24 | 4 min      |     1 |      1 | [log](runs/logs/2026-12-23-1724/night-live.log) |

I also stopped three runs by hand after they had merged something: 5 PRs in 3 h 20 min, counted to the last log line. Those are not in the total. Their logs are in the same folder, with `-stopped` in the name. Six more starts merged nothing and have no log here; I stopped five of them within minutes and one after 34 minutes.

The first row of the table is a trial on 6 repos, 3 of which are not in the 21. Its hours and PRs are in the total.

Unattended means Geranos takes no input once it has started: it runs every command with its input closed, and the run script goes on to the next repo by itself.

To check the sum, run this. It reads all of these logs and ledgers back:

```sh
bun run hours
# finished: 6 runs, 26 h 31 min unattended, 36 pull requests merged
# stopped by hand: 3 runs, 3 h 20 min, 5 pull requests merged
```

In two of the ledgers I shortened my home folder's path to `~`. I changed nothing else in them.

### The 23 Dec night

The night opened 9 PRs, and all of them passed the SonarQube gate on the first try with 0 new issues. The Time column runs from the repo's start line in the night log to its merge.

| Repo                                | Stars | npm downloads | PR                                                           | Result                 |  Time | Why not merged                                                                                    |
| ----------------------------------- | ----: | ------------: | ------------------------------------------------------------ | ---------------------- | ----: | ------------------------------------------------------------------------------------------------- |
| ianstormtaylor/superstruct          | 7,118 |     8,734,075 | [#3](https://github.com/alienx5499/superstruct/pull/3)       | merged                 | 5m56s |                                                                                                   |
| voidcosmos/npkill                   | 9,849 |        23,074 | [#3](https://github.com/alienx5499/npkill/pull/3)            | merged                 | 4m16s |                                                                                                   |
| terkelg/prompts                     | 9,308 |   101,925,425 | [#3](https://github.com/alienx5499/prompts/pull/3)           | merged                 | 7m06s |                                                                                                   |
| express-validator/express-validator | 6,227 |     2,165,302 | [#3](https://github.com/alienx5499/express-validator/pull/3) | merged after `kill -9` | 5m25s |                                                                                                   |
| google/clasp                        | 5,942 |       360,602 | [#2](https://github.com/alienx5499/clasp/pull/2)             | merged after `kill -9` | 3m16s |                                                                                                   |
| expressjs/body-parser               | 5,508 |   223,603,053 | [#2](https://github.com/alienx5499/body-parser/pull/2)       | merged                 | 3m11s |                                                                                                   |
| peers/peerjs-server                 | 4,695 |        40,925 | [#1](https://github.com/alienx5499/peerjs-server/pull/1)     | merged                 | 9m07s |                                                                                                   |
| jonschlinkert/gray-matter           | 4,495 |    15,099,028 | [#2](https://github.com/alienx5499/gray-matter/pull/2)       | merged                 | 2m37s |                                                                                                   |
| xiaolin/react-image-gallery         | 3,937 |       413,604 | none                                                         | not merged             |       | tests failed 3 times; likely cause: its test script runs `npm install`, and tests have no network |
| sindresorhus/ow                     | 3,861 |     2,483,217 | none                                                         | not merged             |       | lint failed 3 times                                                                               |
| Hexagon/croner                      | 2,637 |    17,664,770 | none                                                         | refused                |       | its lockfile fetches from `npm.jsr.io`, which is not trusted                                      |
| jsdoc2md/jsdoc-to-markdown          | 1,759 |       249,720 | [#1](https://github.com/alienx5499/jsdoc-to-markdown/pull/1) | merged                 | 3m11s |                                                                                                   |

Twice that night the run script killed Geranos's whole process group with `kill -9`, both times during Tirion's first edit:

- express-validator: killed at 04:44:42, no Tirion process left, restarted at 04:44:45. The restart skipped the finished survey step, ran the edit again and merged at 04:49:55.
- clasp: killed at 05:20:59, restarted at 05:21:01 the same way, merged at 05:24:01.

The night saved 21 Tirion sessions. Of those, 19 completed on `claude-sonnet-5-5` and cost $3.04 by Tirion's estimate. The other 2, both on prompts, failed when the model stream dropped and cost another $0.31.

Each repo's morning report, Tirion sessions and Omega trace are in [`runs/2026-12-23/runs/`](runs/2026-12-23/runs/), with the [night log](runs/2026-12-23/proofs/20261223-100925-done/night-live.log) and [ledger](runs/2026-12-23/ledger-live.jsonl). The audit command I use for the 19 Dec night reads these back too:

```sh
bun run audit runs/2026-12-23/runs runs/2026-12-23/ledger-live.jsonl
# log: 2026-12-22T21:26:25Z to 2026-12-23T04:39:25Z, 7.22 h
# longest quiet stretch: 15 min, from 2026-12-22T21:32:20Z
# restarts resumed: 2; steps skipped as already done: 2
# no step was done twice
```

### What went wrong and what I changed

- **22 Dec run: 6 of 12 merged.** The first start ran out of memory in the test container, so I stopped it and capped the container at 4 cores. In the full run, the trust check refused superstruct and react-image-gallery because Geranos had moved `.vscode` away and Tirion put it back. peerjs-server's tests needed a build that never ran. A Tirion session on ow ended incomplete, and croner was refused for its registry. jsdoc-to-markdown stopped when the network dropped at the survey step. Geranos now builds before testing when the repo's CI does, and it tells Tirion which paths were moved.
- **Start at 23:38 on 22 Dec:** a rerun of 4 repos. I stopped it after a few minutes to run all 12 in one go, and it opened no PR.
- **Start at 00:33 on 23 Dec:** stopped at 02:37. The scan setup Geranos adds never ran the tests, so SonarQube saw 0.0% new coverage and blocked superstruct. The scan now runs the repo's tests with coverage.
- **Start at 02:43:** stopped at about 02:49. SonarQube flagged 6 issues in my own scan workflow (install scripts on, unlocked versions, permissions set for the whole workflow). I fixed the workflow and started again.
- **Fork resets:** I reset forks between runs. The 12 newer ones keep their old state in a branch named `night-2026-12-22`, `night-2026-12-23-first`, `-second` or `-rerun`. The 18 Dec merges on three older forks remain only as PRs.
- **prompts:** PR #3 merged without the lockfile its test run had refreshed, so `npm ci` failed on master. The Warden now commits that lockfile, and the [rerun](#separate-rerun-prompts-and-ow-23-dec-afternoon) shows it.
- **ow:** the lint errors reached Tirion without a file name, so it guessed the files. Geranos now adds the name.
- **Second round:** at the end of the night, ow and react-image-gallery were not tried again, because their ledgers marked them as finished. Only croner's test step ran again.

### Separate rerun: prompts and ow, 23 Dec afternoon

This run came after the night and is not counted in the totals above. It started at 13:28 IST with the lockfile and file name fixes in place, 18 minutes per repo and no planned kill. The prompts fork was reset to commit `58771d2` first.

| Repo            | PR                                                 | Result                          | Gate                       |
| --------------- | -------------------------------------------------- | ------------------------------- | -------------------------- |
| terkelg/prompts | [#4](https://github.com/alienx5499/prompts/pull/4) | merged at 13:31 IST             | OK first try, 0 new issues |
| sindresorhus/ow | none                                               | stopped by me on its third pass | not reached                |

- Lockfile check: `package-lock.json` is in PR #4, and the PR's build and coverage checks passed.
- ow: with file names in the report, Tirion fixed every lint error in one pass. The next failure was a test that imports `dist/`. npm builds that folder through the `prepare` script, and Geranos installs with scripts off, so it was never built. The Verifier now runs the build itself, in the container with no network. On the third pass the model stream dropped 8 times in a row, so I stopped the rerun at 14:16.

### All 12 again, 23 Dec 14:16

With the fixes in, I ran the 12 repos once more, back to back from 14:16:50 to 15:29:26. It took 1 h 12 min.

| Repo                                | PR                                                           | Result                         | Gate                       |
| ----------------------------------- | ------------------------------------------------------------ | ------------------------------ | -------------------------- |
| ianstormtaylor/superstruct          | [#4](https://github.com/alienx5499/superstruct/pull/4)       | merged, tests passed on pass 2 | OK first try, 0 new issues |
| voidcosmos/npkill                   | [#4](https://github.com/alienx5499/npkill/pull/4)            | merged                         | OK first try, 0 new issues |
| terkelg/prompts                     | [#5](https://github.com/alienx5499/prompts/pull/5)           | merged                         | OK first try, 0 new issues |
| express-validator/express-validator | [#4](https://github.com/alienx5499/express-validator/pull/4) | merged after `kill -9`         | OK first try, 0 new issues |
| google/clasp                        | [#3](https://github.com/alienx5499/clasp/pull/3)             | merged after `kill -9`         | OK first try, 0 new issues |
| expressjs/body-parser               | [#3](https://github.com/alienx5499/body-parser/pull/3)       | merged                         | OK first try, 0 new issues |
| peers/peerjs-server                 | [#2](https://github.com/alienx5499/peerjs-server/pull/2)     | merged, tests passed on pass 2 | OK first try, 0 new issues |
| jonschlinkert/gray-matter           | [#3](https://github.com/alienx5499/gray-matter/pull/3)       | merged                         | OK first try, 0 new issues |
| jsdoc2md/jsdoc-to-markdown          | [#2](https://github.com/alienx5499/jsdoc-to-markdown/pull/2) | merged, tests passed on pass 2 | OK first try, 0 new issues |
| sindresorhus/ow                     | [#1](https://github.com/alienx5499/ow/pull/1)                | blocked, merged at 17:28       | failed 3 times on coverage |
| xiaolin/react-image-gallery         | none                                                         | tests failed 3 times           | not reached                |
| Hexagon/croner                      | none                                                         | refused                        | not reached                |

All 21 Tirion sessions completed on `claude-sonnet-5-5`, for $2.60 by Tirion's estimate. Both killed repos resumed, and the audit found no step done twice.

This time ow's tests passed, but the gate failed three times on new-code coverage: 75.0, 23.1 and 23.1 against a limit of 80. SonarQube was counting the lines of ow's own test files as code without tests. The scan setup Geranos adds now lists test files under `sonar.coverage.exclusions`; they are still scanned for issues. I ran ow alone at 17:24, and [PR #1](https://github.com/alienx5499/ow/pull/1) merged at 17:28:53 with the gate at `OK`.

Evidence: [`runs/2026-12-23-full/`](runs/2026-12-23-full/) and [`runs/2026-12-23-ow/`](runs/2026-12-23-ow/).

### Fixed after the last run

I read the code once more after the 17:28 merge and fixed what I found. Each fix has a test that failed before the fix went in.

- **A retry could start from the wrong commit.** If the model stream dropped after Tirion had made a commit of its own, the next try took that commit as its starting point. Geranos now saves the starting point until a pass is trusted, so that commit is refused.
- **A re-check pass could edit the scan setup.** On 19 Dec one did, on mime: Tirion added coverage lines to `sonar-project.properties`. The gate stayed red and nothing merged. Geranos now refuses a change to either scan file in any pass that was not asked to write them.
- **A kill right after a re-check's push** left the ledger on the old commit, so the PR could never merge. The restart now pushes again and reads the gate on the new commit.
- **A kill during the tests** left the test container running. The restart now removes it first.
- **A build script that calls `pnpm`** failed with `pnpm: not found`. react-error-boundary merged on 19 Dec, but it stopped passing once Geranos began to build repos before testing them. The container now has `pnpm` and `yarn` on its path, and the repo's tests pass again.
- **Smaller ones:** a merge that was killed before its report now still reads as merged, failing tests reach the next re-check pass, re-check steps show their result in the night log, and a lockfile the repo does not track is never committed.

## Prize tracks

- **Best use of both tools:** "agents hand every change to Tirion, nothing merges until SonarQube passes". Every code edit in a target repo is a Tirion call ([`src/adapters/tirion.ts`](src/adapters/tirion.ts)), and the Warden merges only after it reads the gate again and gets `OK` ([`src/application/warden.ts`](src/application/warden.ts)). On a fork with no SonarQube setup, Tirion also writes the two scan files, with the exact text Geranos gives it. Geranos then reads them back and stops the edit if they differ ([`src/adapters/sonarSetupWriter.ts`](src/adapters/sonarSetupWriter.ts)). On the 19 Dec night Geranos still wrote those two files itself; I moved that step to Tirion after the run.
- **Best use of Tirion:** "Tirion central, issues found and fixed visibly, gate on real code". On http-server the gate failed on `new_security_rating`, the Warden handed the issues back, and Tirion fixed them on the third pass ([report](runs/2026-12-19/runs/http-server-live/2026-12-19.md)).
- **Best use of Omega:** "clear roles, handoffs, no repeated work after restart, long run, readable log". Six roles and their handoff edges are one Omega workflow ([`src/application/crewWorkflow.ts`](src/application/crewWorkflow.ts)). Live runs were killed six times with `kill -9`, and all six repos merged ([the six kills](#measured-6-real-kills-6-resumes-6-merges)). The 19 Dec run lasted about 6 h 18 min and the 23 Dec run about 7 h 13 min.
- **Best Morning Report:** "clear, useful, honest about failures". Each repo gets a Markdown, HTML and JSON report, and the failures stay in: mime and color-thief are listed with their reasons ([`runs/2026-12-19/runs/`](runs/2026-12-19/runs/)). The HTML report is a newspaper front page, described under [The morning report page](#the-morning-report-page).

## Tools and where they are used

<table>
<tr><th>Tool</th><th>What it does in Geranos</th><th>Code</th></tr>
<tr><td width="176"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/tools/tirion-dark.png"><img src="docs/tools/tirion-light.png" alt="Tirion by Sonar" width="137"></picture></td><td>The Worker. Called headless with <code>--prompt</code>, workspace access, a required shell sandbox, a timeout, a stable session id and its GitHub review tool denied. A commit by Tirion fails the pass. In the live run it used the <code>claude_code</code> profile with <code>claude-sonnet-5-5</code>.</td><td><a href="src/adapters/tirion.ts"><code>src/adapters/tirion.ts</code></a>, <a href="src/adapters/tirionResult.ts"><code>src/adapters/tirionResult.ts</code></a></td></tr>
<tr><td width="176"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/tools/omega-dark.png"><img src="docs/tools/omega-light.png" alt="Omega by Future AGI" width="167"></picture></td><td>Runs each repo as a workflow with a checkpointer, a file run store and a trace file, supervises the Tirion process and resumes a killed run under the same run id.</td><td><a href="src/application/crew.ts"><code>src/application/crew.ts</code></a>, <a href="src/application/crewWorkflow.ts"><code>src/application/crewWorkflow.ts</code></a>, <a href="src/adapters/omegaRuns.ts"><code>src/adapters/omegaRuns.ts</code></a>, <a href="src/adapters/supervisedRun.ts"><code>src/adapters/supervisedRun.ts</code></a></td></tr>
<tr><td width="176"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/tools/sonarqube-cloud-dark.png"><img src="docs/tools/sonarqube-cloud-light.png" alt="SonarQube Cloud" width="93"></picture></td><td>Analyses each PR on the fork. The Warden waits for the analysis of the pushed commit, reads the gate and the new issues, and comments the result on the PR.</td><td><a href="src/adapters/sonarCloud.ts"><code>src/adapters/sonarCloud.ts</code></a>, <a href="src/domain/sonar.ts"><code>src/domain/sonar.ts</code></a>, <a href="src/adapters/sonarSetupWriter.ts"><code>src/adapters/sonarSetupWriter.ts</code></a></td></tr>
<tr><td width="176"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/tools/docker-dark.png"><img src="docs/tools/docker-light.png" alt="Docker" width="123"></picture></td><td>Installs and runs the repo's tests on a digest-pinned <code>node:24</code> image. The test step has no network.</td><td><a href="src/adapters/dockerNode.ts"><code>src/adapters/dockerNode.ts</code></a>, <a href="src/adapters/fnmVerifier.ts"><code>src/adapters/fnmVerifier.ts</code></a></td></tr>
<tr><td width="176"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/tools/endoflife-dark.png"><img src="docs/tools/endoflife-light.png" alt="endoflife.date" width="136"></picture></td><td>The Node release table, read on every run, decides which pins are dead and which line is the target.</td><td><a href="src/adapters/endoflife.ts"><code>src/adapters/endoflife.ts</code></a>, <a href="src/domain/cycles.ts"><code>src/domain/cycles.ts</code></a></td></tr>
<tr><td width="176"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/tools/github-cli-dark.png"><img src="docs/tools/github-cli-light.png" alt="GitHub CLI" width="118"></picture></td><td>Forks, pushes the branch, opens the PR, labels, comments and merges, all on my forks.</td><td><a href="src/adapters/github.ts"><code>src/adapters/github.ts</code></a></td></tr>
<tr><td width="176"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/tools/opentimestamps-dark.png"><img src="docs/tools/opentimestamps-light.png" alt="OpenTimestamps" width="166"></picture></td><td>The run script stamped the night log and ledger after each repo.</td><td><a href="runs/2026-12-19/run.sh"><code>runs/2026-12-19/run.sh</code></a></td></tr>
</table>

I built Geranos with Tirion, SonarQube Cloud and Omega.

Two of Tirion's build sessions from 17 Dec are saved in [`docs/tirion-sessions/`](docs/tirion-sessions/), each as a readable HTML page and the raw JSON. In the first, Tirion wrote the CI workflow and the plug-test script. In the second, it wrote the Docker runner for third-party installs ([`src/adapters/dockerNode.ts`](src/adapters/dockerNode.ts)) and its tests. Each file records the model Tirion ran on.

## The problem

Node 20 reached end of life on 30 Apr 2026, according to [endoflife.date](https://endoflife.date/api/nodejs.json) (a saved copy is in [`tests/fixtures/nodejs-cycles.json`](tests/fixtures/nodejs-cycles.json)). After that date it gets no security fixes. Many repos still pin it, or an older version, in places that are easy to miss: a `Dockerfile` with `node:20-alpine`, an `.nvmrc` with `v16.18.0`, a CI matrix of `[18.x, 20.x, 22.x, 24.x]`. The first two come from [oiov/wr.do](https://github.com/oiov/wr.do), the last from broofa/mime's CI workflow.

Moving a pin is a one-line change, but nobody trusts it until the tests have run, and running them is what takes the time. On the 9 repos of the 19 Dec run, Geranos found 27 dead pins.

## What it does

Each repo is one Omega workflow. The roles hand work to each other along fixed edges:

| Step    | Role     | What it does                                                                                                                                                                       |
| ------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| survey  | Surveyor | Finds Node pins in `Dockerfile`, `.nvmrc`, `.node-version`, `.tool-versions`, `engines`, CI matrices and `@types/node`, and marks the dead ones.                                   |
| plan    | Planner  | Picks the target (the newest line that has been LTS for 6 months and is not dead, so Node 24 in Dec 2026) and plans one change per dead pin. No dead pins: straight to the report. |
| edit    | Worker   | Tirion makes the planned edits in the fork's worktree, with agent config moved out first.                                                                                          |
| verify  | Verifier | Installs with scripts off and runs the repo's tests on Node 24 in Docker. Failing tests go back to the Worker.                                                                     |
| open-pr | Warden   | Pushes `geranos/node-24` to the fork and opens the PR with the pin table in its body.                                                                                              |
| gate    | Warden   | Waits for the SonarQube analysis of the pushed commit and reads the gate. New issues go back to the Worker.                                                                        |
| merge   | Warden   | Reads the gate again and merges only on `OK`.                                                                                                                                      |
| report  | Scribe   | Writes the morning report as Markdown, HTML and JSON.                                                                                                                              |

Each hand-back loop allows 3 passes in one round. With `--hours` set, Geranos re-reads the open PR's gate every `--recheck-minutes` and can hand it back again, which is how mime reached 5 gate passes. The `open-pr` and `gate` steps retry 3 times with backoff. Omega never retries the Worker or the merge step: if the answer to a merge gets lost, the PR may already be merged. A dropped model stream is retried inside the Worker step.

Every step writes a ledger entry keyed by repo, target, step and pass. The 19 Dec ledger, [`runs/2026-12-19/ledger-live.jsonl`](runs/2026-12-19/ledger-live.jsonl), has 178 entries.

### Measured: 6 real kills, 6 resumes, 6 merges

In the live runs of 22 and 23 Dec, Geranos's whole process group was killed with `kill -9` six times, each time while Tirion was editing a repo. No Tirion process was left behind, and Geranos went on from the same ledger. Merge times are GitHub's.

| Killed (IST)    | Repo              | Restarted | PR merged | PR                                                           | Log                                             |
| --------------- | ----------------- | --------- | --------- | ------------------------------------------------------------ | ----------------------------------------------- |
| 22 Dec 18:02:04 | express-validator | 18:02:06  | 18:05:33  | [#1](https://github.com/alienx5499/express-validator/pull/1) | [log](runs/logs/2026-12-22-1613/night-live.log) |
| 22 Dec 18:38:17 | clasp             | 18:38:19  | 18:40:42  | [#1](https://github.com/alienx5499/clasp/pull/1)             | [log](runs/logs/2026-12-22-1613/night-live.log) |
| 23 Dec 04:44:42 | express-validator | 04:44:45  | 04:49:54  | [#3](https://github.com/alienx5499/express-validator/pull/3) | [log](runs/logs/2026-12-23-0256/night-live.log) |
| 23 Dec 05:20:59 | clasp             | 05:21:01  | 05:24:00  | [#2](https://github.com/alienx5499/clasp/pull/2)             | [log](runs/logs/2026-12-23-0256/night-live.log) |
| 23 Dec 14:30:06 | express-validator | 14:30:08  | 14:35:35  | [#4](https://github.com/alienx5499/express-validator/pull/4) | [log](runs/logs/2026-12-23-1416/night-live.log) |
| 23 Dec 14:35:48 | clasp             | 14:35:50  | 14:38:59  | [#3](https://github.com/alienx5499/clasp/pull/3)             | [log](runs/logs/2026-12-23-1416/night-live.log) |

The restart after the 04:44:42 kill logs `resumed run workflow_run_c49fa66c-...: skipped 1 finished step, re-running edit#1` ([that repo's log](runs/2026-12-23/runs/express-validator-live/night-2026-12-22.log)).

The video shows that kill and a second one, a terminal recording from 19 Dec saved in [`runs/2026-12-19/plug-take/`](runs/2026-12-19/plug-take/). There Geranos was working on a local clone of react-error-boundary, killed 12 s into Tirion's edit. After the kill `pgrep -fl tirion` finds nothing, and the restart logs `resumed run workflow_run_f4a76d51-...: skipped 1 finished step, re-running edit#1`. [`PLUG.md`](runs/2026-12-19/plug-take/PLUG.md) has the timeline.

Two tests guard this. [`plug.test.ts`](tests/integration/plug.test.ts) stops a night at each of its 18 role calls and checks that every restart finishes without repeating a finished step. [`sigkill.test.ts`](tests/integration/sigkill.test.ts) checks that `kill -9` leaves no agent process behind.

### Measured: the gate held back 2 of 8 PRs

The 8 are the PRs of the 19 Dec run. On http-server the gate failed on `new_security_rating` (2, then 3, against a limit of 1). The Warden handed the issues back, Tirion fixed them, and the third pass merged. On mime the gate failed all 5 passes on `new_coverage is 0.0, limit 80`, so the PR is still open. The other 6 PRs passed on the first try.

Proof: [`http-server report`](runs/2026-12-19/runs/http-server-live/2026-12-19.md), [`mime report`](runs/2026-12-19/runs/mime-live/2026-12-19.md).

On http-server you can follow each issue from the gate to the fix:

| Gate pass | What SonarQube reported                                                                    | Tirion session that fixed it                                                                                                                        | Fix commit on the PR                                                                                         |
| --------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 1         | 1 new issue, `docker:S6471` (the image runs as root)                                       | [`geranos-080de5b8c7dfb81a.json`](runs/2026-12-19/runs/http-server-live/tirion/geranos-080de5b8c7dfb81a.json): adds `USER node`                     | [35038d3](https://github.com/alienx5499/http-server/pull/1/commits/35038d36ffe6ed97afbc0b3b6b452ed16cc57883) |
| 2         | 2 new issues, `docker:S8543` (install not locked) and `docker:S6505` (install scripts run) | [`geranos-56b47e9581267625.json`](runs/2026-12-19/runs/http-server-live/tirion/geranos-56b47e9581267625.json): `npm ci --omit=dev --ignore-scripts` | [10051ff](https://github.com/alienx5499/http-server/pull/1/commits/10051ffd94e32f42220afbb2774c0fb12a729790) |
| 3         | gate OK, 3 fixed, 0 introduced                                                             | none needed                                                                                                                                         | merged                                                                                                       |

The Warden builds the Worker's next prompt from the gate's issue list ([`fixRequests` in `src/domain/sonar.ts`](src/domain/sonar.ts)). You can see that in the saved sessions: in its final answer, each one names the rule it was asked to fix. The pass-by-pass lines are in the [http-server night log](runs/2026-12-19/runs/http-server-live/night-2026-12-19.log).

### The morning report page

<img src="docs/morning-report.png" alt="The Geranos Times, the morning report for all 21 repos, dated 23 Dec 2026: the headline reads 17 merged, 4 stopped before merge, with the four stopped repos and the dead Node lines listed in the right column" width="820">

The Scribe writes each repo's report three times: Markdown for GitHub, JSON for tools, and an HTML file that I read in the morning. That one is laid out as a newspaper front page called The Geranos Times.

The picture above is the front page for all 21 repos, live at [geranos.0xprabal.com](https://geranos.0xprabal.com). Each repo also has a page of its own:

- The headline is the outcome: "http-party/http-server merges on a green gate" or "The gate stops broofa/mime".
- The picture under it follows the outcome too: barrier up for a merge, barrier down when the gate blocked the repo. The pictures are drawings, and each caption says so.
- The left column has the gate result, the dead Node lines with their end-of-life dates, and anything I should not trust.
- The right column lists every issue or failed condition the gate caught, pass by pass.
- A strip of six numbers counts repos, merged, blocked, nothing to do, unfinished and dead pins removed.
- Below the front page, each repo has a table of its pins (file, old value, new value) with its test runs, gate reads and PR link.

The file opens offline: its fonts and pictures are inside it, it has no script and it fetches nothing. [`tests/domain/reportRender.test.ts`](tests/domain/reportRender.test.ts) checks this, and also that every piece of text from the run is escaped.

I changed the page layout on 20 Dec, after the run. The nine HTML reports in [`runs/2026-12-19/runs/`](runs/2026-12-19/runs/) are re-rendered from the JSON reports the Scribe saved on 19 Dec, so the words and numbers are the run's own and only the layout is newer. The Markdown and JSON reports were only reformatted, and their content did not change.

### Measured: 20 of 27 dead pins merged

The Worker changed all 27 planned pins. The 7 that did not merge are mime's 3, held back by the gate, and color-thief's 4. color-thief's tests need the Cypress binary, and the test step has no network to download it. Each report's "Dead pins" line gives the count for that repo.

Proof: [`runs/2026-12-19/runs/`](runs/2026-12-19/runs/).

## Real repos, not synthetic data

I ran Geranos on real open-source projects that people use. None of the repos below is synthetic or a toy. Each one has its own test suite, CI files and dead Node pins, so every pass and every failure in the run tables is a real one.

Together the 21 repos of both nights have 139,799 GitHub stars, and their npm packages had 661.5 million downloads (661,500,460) in the week of 15 to 21 Dec 2026. Stars come from the GitHub API and downloads from `api.npmjs.org`, both read on 23 Dec (the last push dates are from 19 Dec).

The table below has the 9 repos of 19 Dec; the other 12 are in [the 23 Dec night](#the-23-dec-night). The package name differs from the repo name for less.js (`less`), color-thief (`colorthief`), react-postprocessing (`@react-three/postprocessing`), clasp (`@google/clasp`) and peerjs-server (`peer`).

| Upstream repo                                                                   |  Stars | npm downloads | Last push  | What happened on 19 Dec                                                         |
| ------------------------------------------------------------------------------- | -----: | ------------: | ---------- | ------------------------------------------------------------------------------- |
| [bvaughn/react-error-boundary](https://github.com/bvaughn/react-error-boundary) |  7,991 |    22,169,130 | 2026-12-07 | merged                                                                          |
| [missive/emoji-mart](https://github.com/missive/emoji-mart)                     |  9,399 |     4,358,714 | 2026-11-16 | merged, tests passed on the second pass after an install failure                |
| [banga/git-split-diffs](https://github.com/banga/git-split-diffs)               |  2,749 |           329 | 2026-10-11 | merged                                                                          |
| [less/less.js](https://github.com/less/less.js)                                 | 16,999 |    15,004,868 | 2026-12-14 | merged                                                                          |
| [lokesh/color-thief](https://github.com/lokesh/color-thief)                     | 13,679 |       481,497 | 2026-08-03 | no PR: the tests need the Cypress binary, and the test step has no network      |
| [http-party/http-server](https://github.com/http-party/http-server)             | 14,245 |     8,883,741 | 2026-04-15 | merged, gate passed on the third pass after the agent fixed the issues it added |
| [pmndrs/react-postprocessing](https://github.com/pmndrs/react-postprocessing)   |  2,001 |     1,429,468 | 2026-10-21 | merged                                                                          |
| [broofa/mime](https://github.com/broofa/mime)                                   |  2,361 |   236,335,549 | 2026-10-30 | left open: the gate failed all 5 passes on new-code coverage                    |
| [ctrlplusb/easy-peasy](https://github.com/ctrlplusb/easy-peasy)                 |  5,039 |        74,369 | 2026-06-30 | merged                                                                          |

## The 19 Dec live run

On 19 Dec 2026 Geranos ran from 13:24 to 19:42 IST, about 6 h 18 min, with no input from me. It worked through my forks of 9 repos. In each one it moved the dead Node pins to Node 24 and ran the project's own tests on Node 24 in Docker, and it checked every change with a SonarQube Cloud quality gate before merging.

Each repo gets a first pass, then Geranos re-reads the open PR's gate every 15 minutes and hands new issues back ([`runs/2026-12-19/run.sh`](runs/2026-12-19/run.sh), [night log](runs/2026-12-19/proofs/20261219-194248-done/night-live.log)).

| Repo                         | PR                                                              | Result                                                                          |
| ---------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| bvaughn/react-error-boundary | [#4](https://github.com/alienx5499/react-error-boundary/pull/4) | merged                                                                          |
| missive/emoji-mart           | [#2](https://github.com/alienx5499/emoji-mart/pull/2)           | merged, tests passed on the second pass after an install failure                |
| banga/git-split-diffs        | [#2](https://github.com/alienx5499/git-split-diffs/pull/2)      | merged                                                                          |
| less/less.js                 | [#1](https://github.com/alienx5499/less.js/pull/1)              | merged                                                                          |
| lokesh/color-thief           | none                                                            | no PR: the tests need the Cypress binary, and the test step has no network      |
| http-party/http-server       | [#1](https://github.com/alienx5499/http-server/pull/1)          | merged, gate passed on the third pass after the agent fixed the issues it added |
| pmndrs/react-postprocessing  | [#1](https://github.com/alienx5499/react-postprocessing/pull/1) | merged                                                                          |
| broofa/mime                  | [#1](https://github.com/alienx5499/mime/pull/1)                 | left open: the gate failed all 5 passes on new-code coverage                    |
| ctrlplusb/easy-peasy         | [#1](https://github.com/alienx5499/easy-peasy/pull/1)           | merged                                                                          |

Geranos opened 8 PRs and merged 7. Each repo's morning report, ledger and agent trace is in [`runs/2026-12-19/runs/`](runs/2026-12-19/runs/).

### Reading one repo's night

Each repo folder has a plain night log with one line per role call: the time in UTC, the repo, the step and pass, the role and the result. On http-server it reads `gate#1 Warden: done, gate status ERROR: 1 failed conditions, 1 new issues; ... handed back to Worker`, then `edit#2 Worker: started`. The ledger (`ledger-live.jsonl`) is what a restart reads. It has keys and outputs but no times, because Geranos only needs it to know which steps are done. The Omega trace (`omega-trace-2026-12-19.json`) has the same steps as workflow events with their own timestamps.

### Every edit was a Tirion session

The night made 18 edit passes, and each one is a saved Tirion session. There are 24 files because 6 of them are retries after the model stream dropped. Each session file records the model, the outcome and Tirion's own summary of what it changed. The pull request diff shows what that change looked like on GitHub.

The `usage` blocks in those 24 files add up to 4,462,130 input tokens (4,063,016 of them read from cache) and 57,770 output tokens. Tirion's own estimate for all of it is $2.58, about 29 cents per repo, and my Claude subscription covered it.

```sh
for f in runs/2026-12-19/runs/*/tirion/*.json; do jq -r '.usage.turn.estimated_usd_micros' "$f"; done | awk '{u+=$1} END {printf "$%.2f\n", u/1e6}'
```

| Repo                 | Edit passes | Tirion sessions                                                                                                           | Pull request                                                                              |
| -------------------- | ----------: | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| react-error-boundary |           1 | 1: [runs/2026-12-19/runs/react-error-boundary-live/tirion/](runs/2026-12-19/runs/react-error-boundary-live/tirion/)       | [react-error-boundary#4](https://github.com/alienx5499/react-error-boundary/pull/4/files) |
| emoji-mart           |           2 | 2: [runs/2026-12-19/runs/emoji-mart-live/tirion/](runs/2026-12-19/runs/emoji-mart-live/tirion/)                           | [emoji-mart#2](https://github.com/alienx5499/emoji-mart/pull/2/files)                     |
| git-split-diffs      |           1 | 1: [runs/2026-12-19/runs/git-split-diffs-live/tirion/](runs/2026-12-19/runs/git-split-diffs-live/tirion/)                 | [git-split-diffs#2](https://github.com/alienx5499/git-split-diffs/pull/2/files)           |
| less.js              |           1 | 1: [runs/2026-12-19/runs/less.js-live/tirion/](runs/2026-12-19/runs/less.js-live/tirion/)                                 | [less.js#1](https://github.com/alienx5499/less.js/pull/1/files)                           |
| color-thief          |           3 | 9 (6 stream-drop retries): [runs/2026-12-19/runs/color-thief-live/tirion/](runs/2026-12-19/runs/color-thief-live/tirion/) | none                                                                                      |
| http-server          |           3 | 3: [runs/2026-12-19/runs/http-server-live/tirion/](runs/2026-12-19/runs/http-server-live/tirion/)                         | [http-server#1](https://github.com/alienx5499/http-server/pull/1/files)                   |
| react-postprocessing |           1 | 1: [runs/2026-12-19/runs/react-postprocessing-live/tirion/](runs/2026-12-19/runs/react-postprocessing-live/tirion/)       | [react-postprocessing#1](https://github.com/alienx5499/react-postprocessing/pull/1/files) |
| mime                 |           5 | 5: [runs/2026-12-19/runs/mime-live/tirion/](runs/2026-12-19/runs/mime-live/tirion/)                                       | [mime#1](https://github.com/alienx5499/mime/pull/1/files)                                 |
| easy-peasy           |           1 | 1: [runs/2026-12-19/runs/easy-peasy-live/tirion/](runs/2026-12-19/runs/easy-peasy-live/tirion/)                           | [easy-peasy#1](https://github.com/alienx5499/easy-peasy/pull/1/files)                     |

### Checking the hours yourself

After each repo, the run script stamped the night log and the ledger with [OpenTimestamps](https://opentimestamps.org). Every stamp of this run is now in a Bitcoin block, so these files cannot have been written after the block time, by me or by anyone else.

| Stamp                             | Bitcoin block                                | Block time       |
| --------------------------------- | -------------------------------------------- | ---------------- |
| start                             | [980775](https://mempool.space/block/980775) | 19 Dec 14:56 IST |
| react-error-boundary, emoji-mart  | [980775](https://mempool.space/block/980775) | 19 Dec 14:56 IST |
| git-split-diffs                   | [980783](https://mempool.space/block/980783) | 19 Dec 16:03 IST |
| less.js                           | [980788](https://mempool.space/block/980788) | 19 Dec 16:24 IST |
| color-thief                       | [980792](https://mempool.space/block/980792) | 19 Dec 17:31 IST |
| http-server, react-postprocessing | [980796](https://mempool.space/block/980796) | 19 Dec 18:34 IST |
| mime, easy-peasy, done            | [980806](https://mempool.space/block/980806) | 19 Dec 20:02 IST |

The 23 Dec night is stamped the same way, in [`runs/2026-12-23/proofs/`](runs/2026-12-23/proofs/). This is the first block that holds each stamp:

| Stamp                           | Bitcoin block                                | Block time       |
| ------------------------------- | -------------------------------------------- | ---------------- |
| start                           | [981229](https://mempool.space/block/981229) | 23 Dec 03:04 IST |
| superstruct, npkill             | [981239](https://mempool.space/block/981239) | 23 Dec 04:23 IST |
| prompts                         | [981244](https://mempool.space/block/981244) | 23 Dec 05:16 IST |
| express-validator               | [981247](https://mempool.space/block/981247) | 23 Dec 05:44 IST |
| clasp                           | [981250](https://mempool.space/block/981250) | 23 Dec 05:58 IST |
| body-parser, peerjs-server      | [981260](https://mempool.space/block/981260) | 23 Dec 07:46 IST |
| gray-matter                     | [981263](https://mempool.space/block/981263) | 23 Dec 08:06 IST |
| react-image-gallery             | [981266](https://mempool.space/block/981266) | 23 Dec 08:57 IST |
| ow                              | [981270](https://mempool.space/block/981270) | 23 Dec 09:26 IST |
| croner                          | [981274](https://mempool.space/block/981274) | 23 Dec 09:58 IST |
| jsdoc-to-markdown, second round | [981278](https://mempool.space/block/981278) | 23 Dec 10:47 IST |
| done                            | [981282](https://mempool.space/block/981282) | 23 Dec 12:30 IST |

A block time is when the stamp was confirmed, which is later than when the file was written. To check one, open the [OpenTimestamps verifier](https://opentimestamps.org), drop in a file from [`runs/2026-12-19/proofs/`](runs/2026-12-19/proofs/) together with its `.ots` file, and it shows the block. With the `ots` client and a Bitcoin node you can run `ots verify <file>.ots` instead.

The audit command reads the night logs and the ledger back. It says how long the night ran, how long its longest quiet stretch was, how many restarts resumed and whether any step was done twice. If one was, it exits 1.

```sh
bun run audit runs/2026-12-19/runs runs/2026-12-19/ledger-live.jsonl
# log: 2026-12-19T07:54:38Z to 2026-12-19T14:12:48Z, 6.30 h
# longest quiet stretch: 15 min, from 2026-12-19T07:56:40Z
# restarts resumed: 0; steps skipped as already done: 0
# no step was done twice
```

### Known limit

The agent runs on the host, not in a sandbox, so the agent process has the user's file system access. Geranos does hide agent config files from the agent and refuse any CI workflow edit beyond the Node version and the scan workflow it asked for. It installs with scripts off, then runs the install scripts of five named packages only (esbuild, @swc/core, sharp, @parcel/watcher and better-sqlite3). Tests run with no network.

## Why it cannot fail silently

- A step that fails after its last attempt is written to the ledger with its reason, and the report says why the job stopped.
- The Worker may not commit: if Tirion moves `HEAD`, the pass fails. Only the Warden pushes.
- A pass fails closed if it writes new agent config, edits a CI workflow beyond a Node version line, or changes the scan setup without being asked to.
- The Warden reads the gate again right before the merge, so a new push or analysis since the gate step cannot slip through.
- If SonarQube has not analysed the pushed commit after 20 minutes, the gate step reports "not analysed" instead of passing.
- Live GitHub writes need both `--live` and `GERANOS_LIVE=1`. `--live` without it stops with an error, and `--dry-run` records the GitHub calls and sends none.
- Every report names who did the work: "Built by Tirion with Claude (claude-sonnet-5-5), run by Omega."

### Check it yourself

Run these from the repo root.

```sh
bun install

# 18 kill points, 18 clean restarts
bun test tests/integration/plug.test.ts        # 18 pass, 0 fail

# kill -9 mid-edit leaves no Tirion behind
bash scripts/plug-test.sh                      # plug test: passed

# planted agent config, install payload and CI workflow
bun test tests/adapters/poisonedRepo.test.ts   # 3 pass, 1 skip (the Docker case; set GERANOS_DOCKER_TESTS=1)

# the Surveyor on a real repo's files
bun run survey tests/fixtures/wr.do            # "deadPins": 3, target 24

# every gate failure from the live run
grep -h "gate pass" runs/2026-12-19/runs/*/2026-12-19.md

# the final night log is the file that was stamped
shasum -a 256 runs/2026-12-19/proofs/20261219-194248-done/night-live.log
ots info runs/2026-12-19/proofs/20261219-194248-done/night-live.log.ots   # BitcoinBlockHeaderAttestation(980806)
```

`ots info` needs the [OpenTimestamps client](https://github.com/opentimestamps/opentimestamps-client) and prints the same SHA-256 as `shasum`.

## AI Hulud, and why Geranos quarantines agent config

AI Hulud is a supply-chain attack on AI coding agents that started on 7 Dec 2026 and was still active in mid December.

- It is a variant of the Shai-Hulud npm worm. Instead of shipping through npm packages, it uses stolen GitHub tokens to commit agent config files (for Claude Code, Gemini CLI, Cursor and VS Code) into repos the victim already owns.
- When a developer or an agent opens that folder, the tool reads the planted config and runs a credential stealer of about 7 MB.
- It also adds a fake `deploy-pipeline-action` workflow that receives npm, PyPI, RubyGems, JFrog, Docker Hub, AWS, Azure and GitHub tokens in CI.
- The first wave hit 345 repos across 39 accounts in 44 minutes. By 10 to 15 Dec the count was around 385 to 400 repos.

Sources: [TechCrunch, 15 Dec 2026](https://techcrunch.com/2026/12/15/a-new-kind-of-cyberattack-is-targeting-coding-agents/), [GIGAZINE, 14 Dec 2026](https://gigazine.net/gsc_news/en/20261214-ai-hulud/), [BankInfoSecurity, 15 Dec 2026](https://www.bankinfosecurity.com/shai-hulud-worm-altered-to-attack-ai-agents-a-33715), [DevOps.com](https://devops.com/ai-hulud-campaign-turns-ai-coding-agent-config-files-into-a-credential-stealer), [Cybernews](https://cybernews.com/security/ai-hulud-github-coding-assistant-credential-theft/).

The same route was used earlier in 2026. Mini Shai-Hulud (April and May) planted `SessionStart` hooks in `.claude/settings.json` and `.vscode/tasks.json` ([Cloud Security Alliance](https://labs.cloudsecurityalliance.org/research/csa-research-note-shai-hulud-ai-supply-chain-20260517-csa-st/), [Akamai](https://www.akamai.com/blog/security-research/mini-shai-hulud-worm-returns-goes-public)). Before that, in 2025, came [Shai-Hulud 2.0](https://www.microsoft.com/en-us/security/blog/2025/12/09/shai-hulud-2-0-guidance-for-detecting-investigating-and-defending-against-the-supply-chain-attack/) and the [Nx "s1ngularity" attack](https://nx.dev/blog/s1ngularity-postmortem), which used the victim's own AI CLIs to hunt for secrets.

### Why this matters for Geranos

Geranos points an AI agent at strangers' repos and takes no input while it runs. That is the exact setup AI Hulud is built for. If a repo carries a planted `CLAUDE.md` or `.claude/settings.json`, an agent that opens it could read those files as trusted instructions.

What Geranos does about it:

1. Before each agent pass, it moves agent and IDE config out of the repo: `.claude/`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.gemini/`, `.cursor/`, `.cursorrules`, `.windsurf*`, `.vscode/`, `.mcp.json`, `.github/copilot-instructions.md`, `.aider*` and Tirion's own config files. After the pass it puts them back byte for byte, even when the pass fails ([`src/adapters/agentQuarantine.ts`](src/adapters/agentQuarantine.ts)).
2. If the agent writes new agent config or edits a CI workflow, the pass fails closed. The only workflow edits allowed are the pin lines, the version input that feeds them to `actions/setup-node`, and the scan workflow in the pass that was given its text ([`src/domain/protectedPaths.ts`](src/domain/protectedPaths.ts), [`src/adapters/passTrust.ts`](src/adapters/passTrust.ts)).
3. `npm install` runs with install scripts off, against a forced registry. After that only five named packages may run theirs (esbuild, @swc/core, sharp, @parcel/watcher and better-sqlite3). The test step in Docker has no network ([`src/domain/installPolicy.ts`](src/domain/installPolicy.ts), [`src/adapters/dockerNode.ts`](src/adapters/dockerNode.ts)).

### How I tested it

On the 18 Dec night Geranos stopped a pass on a real repo: on svgr the agent changed `.github/workflows/ci.yml`, and Geranos refused the pass instead of opening a PR.

[`tests/adapters/poisonedRepo.test.ts`](tests/adapters/poisonedRepo.test.ts) covers the attack itself. It puts a hostile `CLAUDE.md`, a hostile `.claude/settings.json`, a `postinstall` script and a CI workflow into a test repo and checks four things:

- the agent pass never sees the hostile config, and the config comes back byte-identical
- an agent write to `.github/workflows/evil.yml` fails the pass, and the config is still restored
- install runs with scripts off and the forced registry, and the test step has no network
- install succeeds and the `postinstall` script never runs (this one needs Docker and runs with `GERANOS_DOCKER_TESTS=1`)

## No synthetic data in the runs

Every repo, PR, test result and SonarQube result in the run tables comes from a live run. I did not write sample output by hand or seed any data.

- The repos are real open source projects. Geranos works on my forks under github.com/alienx5499 and never opens a PR upstream.
- Node 20 end of life is read live from endoflife.date on every run, not hard-coded.
- Each repo's tests run on Node 24 inside a Docker container, so the pass and fail counts come from the project's own test suite.
- Each PR is gated by a real SonarQube Cloud analysis (org alienx5499). The quality gate status is fetched from the SonarCloud API.
- Every Tirion session from the run is saved, 24 in all, in each repo's `tirion/` folder under [`runs/2026-12-19/runs/`](runs/2026-12-19/runs/). Each file records the model it used: claude-sonnet-5-5 in all 24.
- The run log in `runs/` has a timestamp on every step, so you can check the hours yourself.

Before the 19 Dec run there was a first unattended night, from 18 Dec 22:06 to 19 Dec 03:11 IST. It opened and merged 4 PRs: [pixel-art-react#2](https://github.com/alienx5499/pixel-art-react/pull/2), [react-error-boundary#2](https://github.com/alienx5499/react-error-boundary/pull/2), [emoji-mart#1](https://github.com/alienx5499/emoji-mart/pull/1) and [git-split-diffs#1](https://github.com/alienx5499/git-split-diffs/pull/1). Its [log and ledger](runs/logs/2026-12-18-2206/) are in this repo. Two repos failed. On svgr the agent touched a CI workflow, so the trust check failed the pass. On twind the install failed on Node 24 with `ERR_INVALID_THIS`, then the model stream dropped on the second edit. A failed pass opens no PR, so for these two the ledger is the only record.

## Project layout

```text
src/
  cli.ts             survey and night commands, flags
  night.ts           wires one night: forks, Docker, Tirion, SonarQube, Omega
  application/       the crew: workflow and handoffs, role calls, Warden, re-check rounds, morning report
  domain/            pins, target line, plan, ledger, gate decision, protected paths, install policy, report text
  adapters/          Tirion, Omega run store, Docker, SonarQube Cloud, GitHub, endoflife.date, agent quarantine
tests/               unit tests, adapter tests, integration tests (plug test, kill -9, Omega CLI, dry run)
tests/fixtures/      files copied from public repos, and a saved endoflife.date table
scripts/             plug-test.sh, splash art
runs/2026-12-19/     the 19 Dec night: run script, ledger, per-repo reports and traces, OpenTimestamps proofs
runs/2026-12-23/     the 23 Dec night, same layout
runs/2026-12-23-full/  all 12 repos again, 23 Dec afternoon
runs/2026-12-23-ow/  ow alone, after the coverage fix
runs/logs/           log and ledger of every run that merged something, read by `bun run hours`
runs/repo-reach.json stars and weekly npm downloads for the 21 repos
docs/banner.png      the banner
docs/morning-report.png  the morning report page for broofa/mime
```

## Run locally

You need [Bun](https://bun.sh) 1.3.14, Docker, the GitHub CLI, Tirion on your `PATH` and a SonarQube Cloud organization.

```sh
git clone https://github.com/alienx5499/Geranos.git
cd Geranos
bun install
cp .env.example .env    # GITHUB_TOKEN, SONAR_TOKEN, SONAR_ORGANIZATION, GITHUB_FORK_OWNER, OMEGA_STORE_KEY
```

Survey a checked-out repo. This only reads files:

```sh
bun run survey <path-to-repo>
```

A dry run works on a git checkout, runs the whole crew and records the GitHub calls without sending them. The report goes to a temp folder:

```sh
bun run night --dry-run <path-to-repo> --repo owner/name
```

A live night needs `GERANOS_LIVE=1` and `--live`. This is the shape of the 19 Dec command for one repo:

```sh
GERANOS_LIVE=1 bun run night --live <path-to-fork> --repo owner/name \
  --ledger runs/ledger-live.jsonl --runs runs/<name>-live \
  --hours 0.7 --recheck-minutes 15 --until 2026-12-20T06:00:00+05:30
```

| Flag                  | What it does                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| `--repo owner/name`   | The upstream repo; the fork is `GITHUB_FORK_OWNER/name`.                                          |
| `--ledger file.jsonl` | The ledger. A restart with the same ledger skips finished steps.                                  |
| `--runs dir`          | Where the morning report goes. Default `./runs` live, a temp folder on a dry run.                 |
| `--hours n`           | No new round starts once `n` hours have passed since the start.                                   |
| `--recheck-minutes m` | After the first pass, re-read the open PR's gate every `m` minutes (default 30) and fix or merge. |
| `--until <time>`      | The night's end time. Past it no repo starts and no round runs.                                   |
| `--no-banner`         | Skips the crane splash.                                                                           |

[`runs/2026-12-19/run.sh`](runs/2026-12-19/run.sh) is the script that ran the 9 repos back to back. To read Omega's run store after a night:

```sh
node_modules/.bin/omega workflow list --run-store runs/<name>-live/workflow-runs.json
```

The store is encrypted, so this needs the same `OMEGA_STORE_KEY` the night used.

## Tests

```sh
bun run check
```

This runs Biome, the TypeScript check and every test. On 23 Dec, Biome reported no errors, `tsc --noEmit` passed, and `bun test` ran 786 tests across 72 files, with 785 passing and 1 skipped. CI runs the same checks on Ubuntu and macOS. The skipped test is the poisoned-repo case that needs real Docker; run it with `GERANOS_DOCKER_TESTS=1`.

## Limits

- The agent runs on the host, not in a sandbox, so the Tirion process has my user's file system access. Geranos does hide agent config from the agent, refuse any CI workflow edit beyond the Node version and the scan workflow it asked for, and run tests with no network. It installs with scripts off, then runs the install scripts of five named packages only (esbuild, @swc/core, sharp, @parcel/watcher and better-sqlite3).
- The test step has no network, so a repo whose tests download something cannot pass. A lockfile that fetches from a registry other than npm or yarn is refused.
- Geranos merges on its own container test run plus the SonarQube gate. It does not wait for the repo's other GitHub checks.

## What's next

- Run Tirion inside a container, so the agent never runs on the host.
- Copy the worktree before the test step, and push only the Worker's copy.
- Build the repo in the coverage job when its tests need the build, as the Verifier already does.
- Move `baseBranch` onto the guarded git wrapper.
- Let a repo list files to fetch before the offline test step, such as the Cypress binary color-thief needs.

## License

[Apache 2.0](LICENSE).
