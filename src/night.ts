import { join } from "node:path";
import { dockerNode } from "./adapters/dockerNode";
import { endoflifeCycles } from "./adapters/endoflife";
import { fileLedger } from "./adapters/fileLedger";
import { fnmVerifier } from "./adapters/fnmVerifier";
import { fsRepoFiles } from "./adapters/fsRepoFiles";
import { githubHost, type HostCall, liveExec, recordingExec } from "./adapters/github";
import { nightLogFile } from "./adapters/nightLogFile";
import { omegaRuns } from "./adapters/omegaRuns";
import { type RunProcess, runProcess } from "./adapters/process";
import { runFiles } from "./adapters/runFiles";
import { sha256 } from "./adapters/sha256";
import { sonarCloud, sonarConfigFromEnv, sonarStub } from "./adapters/sonarCloud";
import { withSonarSetup } from "./adapters/sonarSetupWriter";
import { supervisedRun } from "./adapters/supervisedRun";
import { buildModel, tirionStub, tirionWorker } from "./adapters/tirion";
import { retryStreamDrops } from "./adapters/workerRetry";
import { type CrewRun, runCrew } from "./application/crew";
import { decisionLines } from "./application/decisions";
import { writeMorningReport } from "./application/morning";
import type { JobReport, NightLog, NodeCycles } from "./application/ports";
import { recheckPr, runShift, type ShiftClock } from "./application/recheck";
import { withRetries } from "./application/retry";
import { type AnalysisWait, SONAR_WAIT, warden } from "./application/warden";
import { targetMajor } from "./domain/cycles";
import { nightLogName } from "./domain/nightLog";
import { crewLine } from "./domain/prText";
import { secretValues, workerEnv } from "./domain/redact";
import { RECHECK_MS } from "./domain/shift";
import { projectKey } from "./domain/sonarSetup";

export interface NightOptions {
  /** the checked-out repo; it is the worktree every role works in */
  root: string;
  /** owner/name on GitHub */
  repo: string;
  mode: "live" | "dry-run";
  env: Record<string, string | undefined>;
  ledgerPath: string;
  /** where the morning report files go */
  runsDir: string;
  today?: Date;
  cycles?: NodeCycles;
  run?: RunProcess;
  /** runs Tirion itself; Omega's supervisor by default */
  runAgent?: RunProcess;
  has?: (bin: string) => boolean;
  fetch?: typeof fetch;
  /** stop picking new work this many hours after the start; no re-check rounds when unset */
  hours?: number;
  /** the night's end time (epoch ms): no repo starts and no round runs past it */
  untilMs?: number;
  /** time between re-check rounds of the open PR */
  recheckMs?: number;
  clock?: ShiftClock;
}

export interface NightResult {
  run: CrewRun;
  reports: JobReport[];
  decisions: string[];
  /** GitHub calls a dry run recorded instead of sending */
  github: HostCall[];
  /** roles that ran as stand-ins, and why */
  stubs: string[];
  /** the morning report files written */
  morning: string[];
  /** Omega's run store (`omega workflow list --run-store <it>`), its trace file, and the night log */
  omega: { runStore: string; traceFile: string; futureAgi: boolean; nightLog: string };
}

const BASE_BRANCH = "main";

/** The clone's default branch (`origin/HEAD`), so a `master` repo gets its PR on `master`. */
export async function baseBranch(run: RunProcess, root: string): Promise<string> {
  const p = await run(["git", "symbolic-ref", "--short", "refs/remotes/origin/HEAD"], {
    cwd: root,
    timeoutMs: 10_000,
  });
  const ref = p.end.kind === "exit" && p.end.code === 0 ? p.stdout.trim() : "";
  return ref.replace(/^origin\//, "") || BASE_BRANCH;
}
const PLACEHOLDER_ORG = "your-sonar-organization";
const NO_WAIT: AnalysisWait = { ...SONAR_WAIT, maxWaitMs: 0 };
// The endoflife read runs before the crew's workflow, so Omega's step retry cannot cover it.
const CYCLES_RETRY = { attempts: 3, waitMs: 2_000, sleep: (ms: number) => Bun.sleep(ms) };

/** Wires the crew for one local repo and runs it. A dry run sends no GitHub writes. */
export async function runNight(o: NightOptions): Promise<NightResult> {
  const { env, run = runProcess, has = (bin) => Bun.which(bin) !== null } = o;
  const live = o.mode === "live";
  const sonarConfig = sonarConfigFromEnv(env);
  const stubs = [
    ...(has("tirion") ? [] : ["Worker: tirion is not on PATH, so the stub Worker changes nothing"]),
    ...(sonarConfig
      ? []
      : ["Sonar: SONAR_TOKEN is not set, so the stub reports no issues and no gate result"]),
  ];
  if (live && (stubs.length || !env.GITHUB_FORK_OWNER)) {
    throw new Error(
      `live mode needs tirion, SONAR_TOKEN and GITHUB_FORK_OWNER: ${stubs.join("; ")}`,
    );
  }

  const today = o.today ?? new Date();
  const omega = omegaRuns(o.runsDir, env, today);
  const nightLog = join(o.runsDir, nightLogName(today));
  const log = nightLogFile(nightLog);
  try {
    const night = await crewNight(o, { today, stubs, live, sonarConfig, run, has, omega, log });
    return { ...night, omega: { ...pathsOf(omega), nightLog } };
  } finally {
    await log.close();
    await omega.close();
  }
}

const pathsOf = ({ runStore, traceFile, futureAgi }: ReturnType<typeof omegaRuns>) => ({
  runStore,
  traceFile,
  futureAgi,
});

interface Wired {
  today: Date;
  stubs: string[];
  live: boolean;
  sonarConfig: ReturnType<typeof sonarConfigFromEnv>;
  run: RunProcess;
  has: (bin: string) => boolean;
  omega: ReturnType<typeof omegaRuns>;
  log: NightLog;
}

async function crewNight(
  o: NightOptions,
  { today, stubs, live, sonarConfig, run, has, omega, log }: Wired,
): Promise<Omit<NightResult, "omega">> {
  const { root, env } = o;
  const swept = await omega.supervisor.sweepStaleSessions("Geranos restarted");
  if (swept.length)
    await log.record({
      kind: "night",
      text: `${swept.length} Worker sessions left by a killed run marked failed`,
    });
  const cycles = o.cycles ?? endoflifeCycles();
  const fetched = await withRetries(() => cycles.fetch(), {
    ...CYCLES_RETRY,
    onRetry: (attempt, e) =>
      log.record({
        kind: "retry",
        what: "endoflife.date read",
        attempt,
        maxAttempts: 3,
        error: String(e),
      }),
  });
  const recorder = recordingExec();
  const worktreeFor = () => root;
  const host = githubHost({
    forkOwner: env.GITHUB_FORK_OWNER || "your-fork-owner",
    worktreeFor,
    exec: live ? liveExec(run) : recorder.exec,
    dryRun: !live,
  });
  const sonar = sonarConfig ? sonarCloud({ ...sonarConfig, fetch: o.fetch }) : sonarStub;
  const organization = sonarConfig?.organization ?? PLACEHOLDER_ORG;
  const build = buildModel(env);
  // the claude_code connection sometimes drops mid-answer; ten fresh tries, 1 then 2 then 3 min apart, ride out a busy spell
  const STREAM_DROP_RETRY = {
    retries: 10,
    waitMs: 60_000,
    maxWaitMs: 180_000,
    sleep: (ms: number) => Bun.sleep(ms),
  };
  const crew = has("tirion") ? crewLine(build) : undefined;
  const worker = has("tirion")
    ? retryStreamDrops(
        tirionWorker(worktreeFor, {
          build,
          run,
          runAgent:
            o.runAgent ??
            supervisedRun({
              supervisor: omega.supervisor,
              trace: omega.trace,
              env: workerEnv(env),
            }),
          resultDir: join(o.runsDir, "tirion"),
          secrets: secretValues(env),
        }),
        STREAM_DROP_RETRY,
      )
    : tirionStub;
  // the stand-in never analyses anything, so waiting for it would only stall the night
  const wait = sonarConfig ? SONAR_WAIT : NO_WAIT;
  const reports: JobReport[] = [];
  const ledger = fileLedger(o.ledgerPath);

  const target = targetMajor(fetched, today);
  await log.record({
    kind: "night",
    text: `started on ${o.repo}, target Node ${target}, ${o.mode}${crew ? `; ${crew}` : ""}`,
  });
  const roles = {
    worker: withSonarSetup(worker, { organization, worktreeFor }),
    // third-party installs and tests run only in a container; the images ship no pnpm or yarn
    verifier: fnmVerifier(worktreeFor, { run, has: () => false, runner: dockerNode() }),
    warden: warden({
      host,
      sonar,
      base: await baseBranch(run, root),
      projectKeyFor: sonarConfig?.projectKeyFor ?? ((r) => projectKey(organization, r)),
      wait,
      crew,
    }),
    scribe: { record: async (r: JobReport) => void reports.push(r) },
  };
  const job = { repo: o.repo, target };
  let crewRun: CrewRun | undefined;
  const first = async () => {
    crewRun = await runCrew(
      {
        filesFor: () => fsRepoFiles(root),
        cycles: { fetch: async () => fetched },
        today,
        ledger,
        hash: sha256,
        ...roles,
        checkpointer: omega.checkpointer,
        trace: omega.trace,
        log,
      },
      { repos: [o.repo], target },
    );
  };
  await runShift(
    o.clock ?? SONAR_WAIT,
    { hours: o.hours, everyMs: o.recheckMs ?? RECHECK_MS, untilMs: o.untilMs },
    { first, round: () => recheckPr({ ...roles, ledger, hash: sha256, log }, job) },
    log,
  );
  // no crew run means the night's end time had passed before this repo started
  crewRun ??= { resume: { skipped: 0, rerun: 0 }, jobs: [] };
  const ended = crewRun.jobs.map((j) => `${j.repo} ${j.status}`).join(", ");
  await log.record({ kind: "night", text: `finished: ${ended}` });
  const decisions = decisionLines((await ledger.load()).filter((e) => e.repo === o.repo));
  const morning = await writeMorningReport(
    { ledger, desk: runFiles(o.runsDir) },
    { date: today, target, repos: [o.repo], reports, stubs, cycles: fetched, crew },
  );
  return {
    run: crewRun,
    reports,
    decisions,
    github: recorder.calls,
    stubs,
    morning: morning.paths,
  };
}
