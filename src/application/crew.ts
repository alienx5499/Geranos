import {
  AgentWorkflowRunner,
  type AgentWorkflowRunStatus,
  type JsonValue,
  OmegaRuntime,
  ToolRegistry,
  type WorkflowStepHooks,
} from "@future-agi/omega-core";
import {
  contentOf,
  failureOf,
  type Hash,
  indexLedger,
  jobKey,
  type LedgerIndex,
  outcomeOf,
  type ResumeSummary,
  resumeSummary,
  STEPS,
  type StepName,
} from "../domain/ledger";
import { orderForEdit } from "../domain/plan";
import { fixRequests, type GateDecision } from "../domain/sonar";
import { SONAR_SETUP_PATHS } from "../domain/sonarSetup";
import { crewWorkflow, type RoleCalls } from "./crewWorkflow";
import type {
  EditResult,
  Job,
  JobLedger,
  JobReport,
  MergeResult,
  NodeCycles,
  PullRequest,
  RepoFiles,
  Scribe,
  Verifier,
  VerifyResult,
  Warden,
  Worker,
} from "./ports";
import { type PinsReport, type SurveyedPin, survey } from "./survey";

export interface CrewDeps {
  filesFor(repo: string): RepoFiles;
  cycles: NodeCycles;
  today: Date;
  ledger: JobLedger;
  /** makes the ledger keys */
  hash: Hash;
  worker: Worker;
  verifier: Verifier;
  warden: Warden;
  scribe: Scribe;
}

export interface Night {
  repos: string[];
  target: number;
  /** pulls the plug: the step in flight is aborted and no further step starts */
  signal?: AbortSignal;
}

export interface CrewRun {
  /** what this start did with the ledger it found */
  resume: ResumeSummary;
  jobs: { repo: string; status: AgentWorkflowRunStatus }[];
}

interface JobState {
  survey?: PinsReport;
  plan?: { edits: SurveyedPin[]; count: number; setup: string[] };
  edit?: EditResult;
  verify?: VerifyResult;
  "open-pr"?: PullRequest;
  gate?: GateDecision;
  merge?: MergeResult;
}

const LEDGER_STEPS: ReadonlySet<string> = new Set(STEPS);
const asStep = (nodeId: string) => (LEDGER_STEPS.has(nodeId) ? (nodeId as StepName) : null);

function must<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`crew: no ${name} output yet`);
  return value;
}

export async function runCrew(deps: CrewDeps, night: Night): Promise<CrewRun> {
  const index = indexLedger(await deps.ledger.load());
  const jobs = await Promise.all(
    night.repos.map(async (repo) => ({
      repo,
      status: await runJob(deps, index, { repo, target: night.target }, night.signal),
    })),
  );
  return { resume: resumeSummary(index), jobs };
}

async function runJob(
  deps: CrewDeps,
  index: LedgerIndex,
  job: Job,
  signal: AbortSignal | undefined,
): Promise<AgentWorkflowRunStatus> {
  const state: JobState = {};
  const passes = new Map<StepName, number>();
  const remember = (nodeId: string, output: unknown) => {
    (state as Record<string, unknown>)[nodeId] = contentOf(output);
  };
  const keyOf = (step: StepName) =>
    jobKey(deps.hash, job.repo, job.target, step, passes.get(step) ?? 1);

  const calls: RoleCalls = {
    survey: async () => {
      const report = await survey(
        { files: deps.filesFor(job.repo), cycles: deps.cycles },
        job.repo,
        deps.today,
      );
      if (report.target !== job.target) {
        throw new Error(
          `crew: survey target ${report.target} differs from night target ${job.target}`,
        );
      }
      return report;
    },
    plan: async () => {
      const edits = orderForEdit(
        must(state.survey, "survey").pins.filter((p) => p.replacement !== null),
      );
      const setup = must(state.survey, "survey").sonarConfigured ? [] : [...SONAR_SETUP_PATHS];
      return { edits, count: edits.length, setup };
    },
    edit: () =>
      deps.worker.edit({
        ...job,
        attempt: passes.get("edit") ?? 1,
        key: keyOf("edit"),
        edits: must(state.plan, "plan").edits,
        failing: state.verify?.failing ?? [],
        issues: state.gate ? fixRequests(state.gate) : [],
        setup: must(state.plan, "plan").setup,
      }),
    verify: () => deps.verifier.verify(job),
    "open-pr": () => {
      const { edits, setup } = must(state.plan, "plan");
      return deps.warden.openPr({ ...job, edits, setup, otherFiles: state.edit?.otherFiles ?? [] });
    },
    gate: () => deps.warden.gate({ ...job, ...must(state["open-pr"], "open-pr") }),
    merge: () => deps.warden.merge({ ...job, ...must(state["open-pr"], "open-pr") }),
    report: async () => {
      const count = must(state.plan, "plan").count;
      const report: JobReport = {
        ...job,
        outcome: outcomeOf({
          deadPins: count,
          testsPassed: state.verify?.passed ?? false,
          gatePassed: state.gate?.passed ?? false,
          merged: state.merge?.merged ?? false,
        }),
        deadPins: count,
        attempts: passes.get("verify") ?? 0,
        failing: state.verify?.failing ?? [],
        pr: state["open-pr"]?.pr ?? null,
      };
      await deps.scribe.record(report);
      return report;
    },
  };

  // A failed step is written down with its reason, so the report can say why the job stopped.
  // A pulled plug writes nothing (a killed process cannot), and a failed note must not hide the error itself.
  const recorded = Object.fromEntries(
    Object.entries(calls).map(([id, call]) => [
      id,
      () =>
        call().catch(async (e: unknown) => {
          const step = asStep(id);
          if (step !== null && !signal?.aborted) {
            const attempt = passes.get(step) ?? 1;
            const error = failureOf(e);
            await deps.ledger
              .append({ key: keyOf(step), ...job, step, attempt, phase: "failed", error })
              .catch(() => {});
          }
          throw e;
        }),
    ]),
  ) as RoleCalls;

  // Ledger before and after each step; a done key replays its saved output instead of running again.
  const stepHooks: WorkflowStepHooks = {
    beforeNode: async ({ node }) => {
      const step = asStep(node.id);
      if (step === null) return;
      const attempt = (passes.get(step) ?? 0) + 1;
      passes.set(step, attempt);
      const key = jobKey(deps.hash, job.repo, job.target, step, attempt);
      const saved = index.get(key);
      if (saved?.done) {
        remember(node.id, saved.output);
        return { output: saved.output as JsonValue };
      }
      await deps.ledger.append({ key, ...job, step, attempt, phase: "started" });
    },
    afterNode: async ({ node }, { output }) => {
      remember(node.id, output);
      const step = asStep(node.id);
      if (step === null) return;
      const attempt = passes.get(step) ?? 1;
      const key = jobKey(deps.hash, job.repo, job.target, step, attempt);
      await deps.ledger.append({ key, ...job, step, attempt, phase: "done", output });
    },
  };

  const { workflow, tools } = crewWorkflow(recorded);
  const registry = new ToolRegistry();
  for (const t of tools) registry.register(t);
  // journal off: the job ledger already records every tool step, Omega's own journal would duplicate it.
  const runner = new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools: registry }),
    journal: false,
    stepHooks,
  });
  return (await runner.run(workflow, { input: { ...job }, signal })).status;
}
