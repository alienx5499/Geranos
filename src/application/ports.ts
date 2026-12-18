import type { NodeCycle } from "../domain/cycles";
import type { JobOutcome, LedgerEntry } from "../domain/ledger";
import type { MorningReport } from "../domain/morningReport";
import type { GateDecision, QualityGate, SonarIssue, VortexCheck } from "../domain/sonar";
import type { SurveyedPin } from "./survey";

export interface RepoFiles {
  /** repo-relative paths of every file */
  list(): Promise<string[]>;
  read(path: string): Promise<string>;
}

export interface NodeCycles {
  fetch(): Promise<NodeCycle[]>;
}

/** Append-only job ledger; entries are read once at start-up. */
export interface JobLedger {
  load(): Promise<LedgerEntry[]>;
  append(entry: LedgerEntry): Promise<void>;
}

export interface Job {
  repo: string;
  target: number;
}

export interface EditTask extends Job {
  attempt: number;
  /** ledger key of this edit pass: the same after a restart, different on each fix pass */
  key: string;
  /** dead pins in Planner order, each with its replacement */
  edits: SurveyedPin[];
  /** test names the Verifier reported on the previous pass; empty on the first */
  failing: string[];
  /** SonarQube issues and failed gate conditions from the last failed gate; empty before any */
  issues: string[];
}

export type EditResult = {
  changed: string[];
  /** Tirion's own SonarQube check of the edit; null when it did not run */
  vortex?: VortexCheck | null;
  /** approval requests Tirion allowed unattended, as it printed them */
  asks?: string[];
};
export type VerifyResult = { passed: boolean; failing: string[] };
export type PullRequest = { pr: string };
export type MergeResult = { merged: boolean; reason?: string };

/** Edits files in the repo's worktree. Holds no merge tool. */
export interface Worker {
  edit(task: EditTask): Promise<EditResult>;
}

/** Runs the repo's own tests on the target Node; the exit code decides, not a model. */
export interface Verifier {
  verify(job: Job): Promise<VerifyResult>;
}

/** Opens the PR, reads the quality gate and is the only role that merges. */
export interface Warden {
  openPr(change: Job & { edits: SurveyedPin[] }): Promise<PullRequest>;
  gate(job: Job & PullRequest): Promise<GateDecision>;
  merge(job: Job & PullRequest): Promise<MergeResult>;
}

export type JobReport = Job & {
  outcome: JobOutcome;
  deadPins: number;
  /** Verifier passes made */
  attempts: number;
  failing: string[];
  pr: string | null;
};

export interface Scribe {
  record(report: JobReport): Promise<void>;
}

/** Where the Scribe files the morning report; returns the paths it wrote. */
export interface ReportDesk {
  publish(report: MorningReport): Promise<string[]>;
}

/** Where SonarQube Cloud analysed: a branch or a pull request number. */
export type SonarRef = { branch: string } | { pullRequest: string };

/** Read-only SonarQube results for a repo. */
export interface Sonar {
  /** unresolved issues */
  issues(repo: string, ref: SonarRef): Promise<SonarIssue[]>;
  gate(repo: string, ref: SonarRef): Promise<QualityGate>;
}

/** GitHub side of a change. Every write goes to the night's fork, never to the upstream repo. */
export interface CodeHost {
  fork(repo: string): Promise<{ fork: string }>;
  /** puts the repo's worktree on `branch`, keeping its edits */
  branch(o: { repo: string; branch: string }): Promise<void>;
  /** commits the worktree and pushes `branch` to the fork */
  push(o: { repo: string; fork: string; branch: string; message: string }): Promise<void>;
  /** opens the PR inside the fork, or returns the one already open for `branch` */
  openPr(o: {
    fork: string;
    branch: string;
    base: string;
    title: string;
    body: string;
  }): Promise<PullRequest>;
  merge(o: PullRequest): Promise<MergeResult>;
  comment(o: PullRequest & { body: string }): Promise<void>;
}
