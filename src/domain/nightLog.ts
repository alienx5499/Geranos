import { day } from "./cycles";
import { plural } from "./reportStory";

/** One role step as the night log sees it. */
export interface StepRef {
  repo: string;
  step: string;
  attempt: number;
  role: string;
}

/** What the night log records; the writer stamps each with the time it happened. */
export type NightEvent =
  | (StepRef & {
      kind: "step";
      /** replayed: finished before a restart, its saved output used instead of running it again */
      phase: "started" | "done" | "replayed" | "failed";
      detail?: string;
    })
  | { kind: "retry"; what: string; attempt: number; maxAttempts: number; error: string }
  | (StepRef & { kind: "waiting"; sinceMs: number })
  /** what one SonarQube poll found while the Warden waits */
  | { kind: "sonar"; repo: string; pr: string; seen: string; sinceMs: number }
  | { kind: "resumed"; repo: string; runId: string; skipped: number; rerunning: string | null }
  | { kind: "night"; text: string };

const NEWLINES = /\r?\n/g;
const oneLine = (text: string) => text.replace(NEWLINES, " ");
const stamp = (at: Date) => `${at.toISOString().slice(0, 19)}Z`;
const who = (s: StepRef) => `${s.repo} ${s.step}#${s.attempt} ${s.role}`;

function said(e: NightEvent): string {
  switch (e.kind) {
    case "step": {
      const detail = e.detail ?? "";
      if (e.phase === "started") return `${who(e)}: started`;
      if (e.phase === "failed") return `${who(e)}: FAILED, ${detail}`;
      if (e.phase === "replayed")
        return `${who(e)}: already done before the restart, not run again (${detail})`;
      return `${who(e)}: done, ${detail}`;
    }
    case "retry":
      return `${e.what}: attempt ${e.attempt} of ${e.maxAttempts} failed (${e.error}), retrying`;
    case "waiting":
      return `${who(e)}: still working, ${Math.floor(e.sinceMs / 60_000)} min so far`;
    case "sonar": {
      const min = Math.floor(e.sinceMs / 60_000);
      return `${e.repo} PR ${e.pr} SonarQube: ${e.seen}${min ? `, waited ${min} min` : ""}`;
    }
    case "resumed":
      return `${e.repo} resumed run ${e.runId}: skipped ${plural(e.skipped, "finished step")}, ${
        e.rerunning ? `re-running ${e.rerunning}` : "nothing left to re-run"
      }`;
    case "night":
      return `night: ${e.text}`;
  }
}

/** One line of `runs/night-<date>.log`. */
export const nightLogLine = (at: Date, e: NightEvent): string => `${stamp(at)} ${oneLine(said(e))}`;

export const nightLogName = (date: Date) => `night-${day(date)}.log`;

/** A saved workflow step: its node, how it ended and its output. */
export interface SavedStep {
  nodeId: string;
  status: string;
  output?: unknown;
}

/**
 * Where a run cut off mid-way picks up: passes finished per role step, each node's last output, how many
 * role steps it will not run again, and the step it runs next (`step#pass`).
 */
export function resumePoint(
  steps: readonly SavedStep[],
  next: readonly string[],
  roleSteps: ReadonlySet<string>,
) {
  const passes = new Map<string, number>();
  const outputs = new Map<string, unknown>();
  for (const s of steps) {
    if (s.status !== "succeeded") continue;
    outputs.set(s.nodeId, s.output);
    if (roleSteps.has(s.nodeId)) passes.set(s.nodeId, (passes.get(s.nodeId) ?? 0) + 1);
  }
  let skipped = 0;
  for (const n of passes.values()) skipped += n;
  const first = next[0];
  return {
    passes,
    outputs,
    skipped,
    rerunning: first === undefined ? null : `${first}#${(passes.get(first) ?? 0) + 1}`,
  };
}
