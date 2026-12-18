import {
  type AgentWorkflowRunStatus,
  type AgentWorkflowStreamEvent,
  createOmega,
  createWorkflowCheckpointer,
  InMemoryWorkflowRunStore,
  type JsonValue,
  type TraceSink,
  type WorkflowCheckpointer,
  type WorkflowStepHooks,
} from "@future-agi/omega-core";
import {
  contentOf,
  failureOf,
  type Hash,
  indexLedger,
  jobKey,
  type LedgerIndex,
  nextStep,
  type ResumeSummary,
  resumeSummary,
  STEPS,
  type StepName,
} from "../domain/ledger";
import { resumePoint } from "../domain/nightLog";
import {
  crewWorkflow,
  NETWORK_RETRY,
  ROLE_OF,
  type RoleCalls,
  type StepRetry,
} from "./crewWorkflow";
import { stepSummary } from "./decisions";
import { type StoppedRun, stoppedRun } from "./omegaThread";
import type { Job, JobLedger, NightLog } from "./ports";
import { type JobState, type RoleDeps, roleCalls } from "./roleCalls";

export interface CrewDeps extends RoleDeps {
  ledger: JobLedger;
  /** makes the ledger keys */
  hash: Hash;
  /** Omega's checkpointer over its run store: every round is saved, so a killed run resumes from its last one */
  checkpointer?: WorkflowCheckpointer;
  /** where Omega's trace events go (trace file, Future AGI) */
  trace?: TraceSink;
  log?: NightLog;
  /** retry of the steps that read over the network */
  retry?: StepRetry;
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

const LEDGER_STEPS: ReadonlySet<string> = new Set(STEPS);
const asStep = (nodeId: string) => (LEDGER_STEPS.has(nodeId) ? (nodeId as StepName) : null);

const NO_LOG: NightLog = { record: async () => {} };

/** One Omega thread per repo job, so a restart finds the job's own last run. */
export const threadOf = (job: Job) => `geranos:${job.repo}:node-${job.target}`;

export async function runCrew(deps: CrewDeps, night: Night): Promise<CrewRun> {
  const index = indexLedger(await deps.ledger.load());
  const checkpointer =
    deps.checkpointer ?? createWorkflowCheckpointer({ store: new InMemoryWorkflowRunStore() });
  // Read where each job stopped before any job writes: the file store's reads take no lock.
  const jobs = night.repos.map((repo) => ({ repo, target: night.target }));
  const stopped = await Promise.all(jobs.map((job) => stoppedRun(checkpointer, threadOf(job))));
  const statuses = await Promise.all(
    jobs.map((job, i) =>
      runJob({ ...deps, checkpointer }, index, job, stopped[i] ?? null, night.signal),
    ),
  );
  return {
    resume: resumeSummary(index),
    jobs: jobs.map(({ repo }, i) => ({ repo, status: statuses[i] ?? "failed" })),
  };
}

async function runJob(
  deps: CrewDeps & { checkpointer: WorkflowCheckpointer },
  index: LedgerIndex,
  job: Job,
  stopped: StoppedRun | null,
  signal: AbortSignal | undefined,
): Promise<AgentWorkflowRunStatus> {
  const log = (deps.log ?? NO_LOG).record;
  // A job whose report is written is done: no new Omega run. A run cut off after the report still resumes,
  // so Omega's own record of it ends succeeded (its steps replay from the ledger).
  if (!stopped && nextStep(index, deps.hash, job.repo, job.target) === null) {
    await log({ kind: "night", text: `${job.repo} finished in an earlier run; not run again` });
    return "succeeded";
  }
  const state: JobState = {};
  const passes = new Map<StepName, number>();
  const remember = (nodeId: string, output: unknown) => {
    (state as Record<string, unknown>)[nodeId] = contentOf(output);
  };

  const keyOf = (step: StepName) =>
    jobKey(deps.hash, job.repo, job.target, step, passes.get(step) ?? 1);
  const refOf = (step: StepName) => ({
    repo: job.repo,
    step,
    attempt: passes.get(step) ?? 1,
    role: ROLE_OF[step],
  });
  const said = (step: StepName, phase: "done" | "replayed", output: unknown) =>
    log({ kind: "step", ...refOf(step), phase, detail: stepSummary(step, output) });

  // A run killed mid-way resumes from its last saved round; the steps before it are not run again,
  // so their outputs and pass counts come from that round.
  if (stopped) {
    const point = resumePoint(stopped.steps, stopped.next, LEDGER_STEPS);
    for (const [node, output] of point.outputs) remember(node, output);
    for (const [step, n] of point.passes) passes.set(step as StepName, n);
    const { skipped, rerunning } = point;
    await log({ kind: "resumed", repo: job.repo, runId: stopped.runId, skipped, rerunning });
  }

  const calls = roleCalls(deps, job, { state, passes, keyOf });

  // The thrown error itself, kept for the failure note: Omega's event carries only its message.
  const thrown = new Map<string, unknown>();
  const recorded = Object.fromEntries(
    Object.entries(calls).map(([id, call]) => [
      id,
      () =>
        call().catch((e: unknown) => {
          thrown.set(id, e);
          throw e;
        }),
    ]),
  ) as RoleCalls;

  // A step that failed after its last attempt is written down with its reason, so the report can say why the job
  // stopped. A killed process writes nothing more, and a failed note must not hide the error itself.
  const onEvent = async (e: AgentWorkflowStreamEvent) => {
    const step = asStep(e.nodeId ?? "");
    if (step === null || signal?.aborted) return;
    const ref = refOf(step);
    if (e.kind === "workflow.step.retrying")
      await log({
        kind: "retry",
        what: `${ref.repo} ${ref.step}#${ref.attempt} ${ref.role}`,
        attempt: e.attempt ?? 1,
        maxAttempts: Number(e.metadata?.maxAttempts ?? 1),
        error: failureOf(thrown.get(step) ?? e.error),
      });
    if (e.kind !== "workflow.step.failed") return;
    const error = failureOf(thrown.get(step) ?? e.error);
    await deps.ledger
      .append({ key: keyOf(step), ...job, step, attempt: ref.attempt, phase: "failed", error })
      .catch(() => {});
    await log({ kind: "step", ...ref, phase: "failed", detail: error });
  };

  // Ledger before and after each step; a done key replays its saved output instead of running again.
  const stepHooks: WorkflowStepHooks = {
    beforeNode: async ({ node }) => {
      const step = asStep(node.id);
      if (step === null) return;
      const attempt = (passes.get(step) ?? 0) + 1;
      passes.set(step, attempt);
      const key = keyOf(step);
      const saved = index.get(key);
      if (saved?.done) {
        remember(node.id, saved.output);
        await said(step, "replayed", saved.output);
        return { output: saved.output as JsonValue };
      }
      await deps.ledger.append({ key, ...job, step, attempt, phase: "started" });
      await log({ kind: "step", ...refOf(step), phase: "started" });
    },
    afterNode: async ({ node }, { output }) => {
      remember(node.id, output);
      const step = asStep(node.id);
      if (step === null) return;
      await deps.ledger.append({
        key: keyOf(step),
        ...job,
        step,
        attempt: passes.get(step) ?? 1,
        phase: "done",
        output,
      });
      await said(step, "done", output);
    },
  };

  const { workflow, tools } = crewWorkflow(recorded, deps.retry ?? NETWORK_RETRY);
  // The job ledger is the idempotency record: a done key replays its output, so Omega's tool journal stays off.
  const app = createOmega({ tools: [...tools], journal: false, trace: deps.trace });
  const run = await app.runWorkflow(
    workflow,
    { ...job },
    { threadId: threadOf(job), checkpointer: deps.checkpointer, stepHooks, onEvent, signal },
  );
  return run.status;
}
