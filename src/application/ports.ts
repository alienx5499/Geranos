import type { NodeCycle } from "../domain/cycles";
import type { JobOutcome, LedgerEntry } from "../domain/ledger";
import type { MorningReport } from "../domain/morningReport";
import type { NightEvent } from "../domain/nightLog";
import type { Label } from "../domain/prLabels";
import type { GateDecision, QualityGate, SonarIssue, VortexCheck } from "../domain/sonar";
import type { OtherFile } from "../domain/workerNotes";
import type { SurveyedPin } from "./survey";

export interface RepoFiles {
  /** repo-relative paths of every file */
  list(): Promise<string[]>;
  read(path: string): Promise<string>;
}

/** The clock the gate's wait and the shift's rounds run on; injected so tests do not sleep. */
export interface ShiftClock {
  now(): number;
  sleep(ms: number): Promise<void>;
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
  /** files to add so SonarQube analyses the repo's PRs; empty when it already does */
  setup: string[];
  /** the text of each `setup` file, for the Worker to write as given */
  setupFiles?: readonly { path: string; content: string }[];
}

export type EditResult = {
  changed: string[];
  /** Tirion's own SonarQube check of the edit; null when it did not run */
  vortex?: VortexCheck | null;
  /** approval requests Tirion allowed unattended, as it printed them */
  asks?: string[];
  /** files changed outside the planned pin moves and setup files, with the Worker's reason */
  otherFiles?: OtherFile[];
  /** the Tirion session that made this pass, and its cost estimate in dollars */
  session?: { id: string; usd: number | null };
};
export type VerifyResult = {
  passed: boolean;
  failing: string[];
  /** names the install added that the lockfile before it lacked, for the report */
  newPackages?: string[];
  /** the lockfile this run refreshed because a moved pin left it stale; it belongs in the commit */
  relocked?: string;
};
/** `sha`: the head commit pushed, when known; the gate waits for SonarQube to analyse that one. */
export type PullRequest = { pr: string; sha?: string | null };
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
  /** `fixing`: the failed gate this push answers, on a fix pass */
  openPr(
    change: Job & {
      edits: SurveyedPin[];
      setup: string[];
      /** the edit's files and a refreshed lockfile; only these are committed, never other test output */
      files: string[];
      otherFiles?: OtherFile[];
      fixing?: GateDecision | null;
    },
  ): Promise<PullRequest>;
  /** `earlier`: the last gate on this PR, so issues it named and that are gone now count as fixed */
  gate(job: Job & PullRequest & { earlier?: GateDecision | null }): Promise<GateDecision>;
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

/** The readable night log: one line per handoff, retry, wait and resume. */
export interface NightLog {
  record(event: NightEvent): Promise<void>;
}

/** Where the Scribe files the morning report; returns the paths it wrote. */
export interface ReportDesk {
  publish(report: MorningReport): Promise<string[]>;
}

/** Where SonarQube Cloud analysed: a branch or a pull request number. */
export type SonarRef = { branch: string } | { pullRequest: string };

/** SonarQube's last analysis of a PR: when, and of which commit. */
export type PullRequestAnalysis = { sha: string | null; analysedAt: string };

/** Read-only SonarQube results for a repo. */
export interface Sonar {
  /** unresolved issues; a PR that was never analysed reads as none, so wait for its analysis first */
  issues(repo: string, ref: SonarRef): Promise<SonarIssue[]>;
  gate(repo: string, ref: SonarRef): Promise<QualityGate>;
  /** null until SonarQube has analysed the PR */
  pullRequestAnalysis(repo: string, pr: string): Promise<PullRequestAnalysis | null>;
}

/** GitHub side of a change. Every write goes to the night's fork, never to the upstream repo. */
export interface CodeHost {
  fork(repo: string): Promise<{ fork: string }>;
  /** puts the repo's worktree on `branch`, keeping its edits */
  branch(o: { repo: string; branch: string }): Promise<void>;
  /** commits the worktree and pushes `branch` to the fork; returns the commit pushed when known */
  /** commits only `files`, the edit's change set, then pushes */
  push(o: {
    repo: string;
    fork: string;
    branch: string;
    message: string;
    files: string[];
  }): Promise<{
    sha: string | null;
  }>;
  /** account steps a new SonarQube project needs (fork secret, project import); never automated live */
  prepareAnalysis(o: { fork: string; projectKey: string }): Promise<void>;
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
  /** creates the labels in the PR's fork if missing, then replaces the PR's labels with exactly these */
  setLabels(o: PullRequest & { labels: readonly Label[] }): Promise<void>;
}
