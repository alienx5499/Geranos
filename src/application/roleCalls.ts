import { outcomeOf, type StepName } from "../domain/ledger";
import { orderForEdit } from "../domain/plan";
import { fixRequests, type GateDecision } from "../domain/sonar";
import { SONAR_SETUP_PATHS } from "../domain/sonarSetup";
import { committedFiles } from "./committedFiles";
import type { RoleCalls } from "./crewWorkflow";
import type {
  EditResult,
  Job,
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

/** The roles of the crew. */
export interface RoleDeps {
  filesFor(repo: string): RepoFiles;
  cycles: NodeCycles;
  today: Date;
  worker: Worker;
  verifier: Verifier;
  warden: Warden;
  scribe: Scribe;
}

/** What each role handed on so far in one job, by step. */
export interface JobState {
  survey?: PinsReport;
  plan?: { edits: SurveyedPin[]; count: number; setup: string[] };
  edit?: EditResult;
  verify?: VerifyResult;
  "open-pr"?: PullRequest;
  gate?: GateDecision;
  merge?: MergeResult;
}

/** The job's progress the calls read: outputs so far, passes per step, and the ledger key of a step's pass. */
export interface JobProgress {
  state: JobState;
  passes: ReadonlyMap<StepName, number>;
  keyOf(step: StepName): string;
}

function must<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`crew: no ${name} output yet`);
  return value;
}

/** One call per workflow step: each role works from what the steps before it handed on. */
export function roleCalls(
  deps: RoleDeps,
  job: Job,
  { state, passes, keyOf }: JobProgress,
): RoleCalls {
  return {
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
      // state.gate is set only once a gate has run, so here it is the red gate this pass answers
      const edit = must(state.edit, "edit");
      const { otherFiles = [] } = edit;
      const files = committedFiles(edit, state.verify);
      return deps.warden.openPr({ ...job, edits, setup, files, otherFiles, fixing: state.gate });
    },
    gate: () =>
      deps.warden.gate({ ...job, ...must(state["open-pr"], "open-pr"), earlier: state.gate }),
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
}
