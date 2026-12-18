import type { NodeCycle } from "../domain/cycles";
import type { JobOutcome, LedgerEntry } from "../domain/ledger";
import type { QualityGate, SonarIssue } from "../domain/sonar";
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
  /** dead pins in Planner order, each with its replacement */
  edits: SurveyedPin[];
  /** test names the Verifier reported on the previous pass; empty on the first */
  failing: string[];
}

export type EditResult = { changed: string[] };
export type VerifyResult = { passed: boolean; failing: string[] };
export type PullRequest = { pr: string };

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
  openPr(job: Job): Promise<PullRequest>;
  gate(job: Job & PullRequest): Promise<{ passed: boolean }>;
  merge(job: Job & PullRequest): Promise<{ merged: boolean }>;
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

/** Where SonarQube Cloud analysed: a branch or a pull request number. */
export type SonarRef = { branch: string } | { pullRequest: string };

/** Read-only SonarQube results for a repo. */
export interface Sonar {
  /** unresolved issues */
  issues(repo: string, ref: SonarRef): Promise<SonarIssue[]>;
  gate(repo: string, ref: SonarRef): Promise<QualityGate>;
}
