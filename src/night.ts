import { join } from "node:path";
import { endoflifeCycles } from "./adapters/endoflife";
import { fileLedger } from "./adapters/fileLedger";
import { fnmVerifier } from "./adapters/fnmVerifier";
import { fsRepoFiles } from "./adapters/fsRepoFiles";
import { githubHost, type HostCall, liveExec, recordingExec } from "./adapters/github";
import { type RunProcess, runProcess } from "./adapters/process";
import { runFiles } from "./adapters/runFiles";
import { sha256 } from "./adapters/sha256";
import { sonarCloud, sonarConfigFromEnv, sonarStub } from "./adapters/sonarCloud";
import { withSonarSetup } from "./adapters/sonarSetupWriter";
import { tirionStub, tirionWorker } from "./adapters/tirion";
import { type CrewRun, runCrew } from "./application/crew";
import { decisionLines } from "./application/decisions";
import { writeMorningReport } from "./application/morning";
import type { JobReport, NodeCycles } from "./application/ports";
import { type AnalysisWait, SONAR_WAIT, warden } from "./application/warden";
import { targetMajor } from "./domain/cycles";
import { secretValues } from "./domain/redact";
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
  has?: (bin: string) => boolean;
  fetch?: typeof fetch;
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
}

const BASE_BRANCH = "main";
const PLACEHOLDER_ORG = "your-sonar-organization";
const NO_WAIT: AnalysisWait = { ...SONAR_WAIT, maxWaitMs: 0 };

/** Wires the crew for one local repo and runs it. A dry run sends no GitHub writes. */
export async function runNight(o: NightOptions): Promise<NightResult> {
  const { root, env, run = runProcess, has = (bin) => Bun.which(bin) !== null } = o;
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
  const fetched = await (o.cycles ?? endoflifeCycles()).fetch();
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
  const worker = has("tirion")
    ? tirionWorker(worktreeFor, {
        run,
        resultDir: join(o.runsDir, "tirion"),
        secrets: secretValues(env),
      })
    : tirionStub;
  // the stand-in never analyses anything, so waiting for it would only stall the night
  const wait = sonarConfig ? SONAR_WAIT : NO_WAIT;
  const reports: JobReport[] = [];
  const ledger = fileLedger(o.ledgerPath);

  const target = targetMajor(fetched, today);
  const crewRun = await runCrew(
    {
      filesFor: () => fsRepoFiles(root),
      cycles: { fetch: async () => fetched },
      today,
      ledger,
      hash: sha256,
      worker: withSonarSetup(worker, { organization, worktreeFor }),
      verifier: fnmVerifier(worktreeFor, { run, has }),
      warden: warden({
        host,
        sonar,
        base: BASE_BRANCH,
        projectKeyFor: sonarConfig?.projectKeyFor ?? ((r) => projectKey(organization, r)),
        wait,
      }),
      scribe: { record: async (r) => void reports.push(r) },
    },
    { repos: [o.repo], target },
  );
  const decisions = decisionLines((await ledger.load()).filter((e) => e.repo === o.repo));
  const morning = await writeMorningReport(
    { ledger, desk: runFiles(o.runsDir) },
    { date: today, target, repos: [o.repo], reports, stubs, cycles: fetched },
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
