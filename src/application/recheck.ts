import { failureOf, type Hash, jobKey, type StepName } from "../domain/ledger";
import { endOfShift, openPullRequest, roundFits } from "../domain/shift";
import { fixRequests, type GateDecision } from "../domain/sonar";
import { committedFiles } from "./committedFiles";
import { ROLE_OF } from "./crewWorkflow";
import { stepSummary } from "./decisions";
import type {
  EditResult,
  Job,
  JobLedger,
  JobReport,
  NightLog,
  Scribe,
  ShiftClock,
  Verifier,
  VerifyResult,
  Warden,
  Worker,
} from "./ports";

/** Edit passes one PR may take in all, crew and re-checks together; each one is a paid model call. */
export const MAX_EDIT_PASSES = 6;

export interface RecheckDeps {
  ledger: JobLedger;
  hash: Hash;
  worker: Worker;
  verifier: Verifier;
  warden: Warden;
  scribe: Scribe;
  log: NightLog;
}

/**
 * Re-reads the gate of the PR a finished job left open: green merges, red with something named goes
 * through one fix pass (edit, tests, push). Each step lands in the ledger under a new pass key.
 */
export async function recheckPr(deps: RecheckDeps, job: Job): Promise<void> {
  const open = openPullRequest(await deps.ledger.load(), job);
  if (!open) return;
  const step = async <T>(name: StepName, call: (attempt: number) => Promise<T>): Promise<T> => {
    const attempt = open.next[name]++;
    const ref = { repo: job.repo, step: name, attempt, role: ROLE_OF[name] };
    const entry = {
      key: jobKey(deps.hash, job.repo, job.target, name, attempt),
      ...job,
      step: name,
      attempt,
    };
    await deps.ledger.append({ ...entry, phase: "started" });
    await deps.log.record({ kind: "step", ...ref, phase: "started" });
    try {
      const output = await call(attempt);
      await deps.ledger.append({ ...entry, phase: "done", output: { content: output } });
      await deps.log.record({
        kind: "step",
        ...ref,
        phase: "done",
        detail: stepSummary(name, { content: output }),
      });
      return output;
    } catch (e) {
      const error = failureOf(e);
      await deps.ledger.append({ ...entry, phase: "failed", error });
      await deps.log.record({ kind: "step", ...ref, phase: "failed", detail: error });
      throw e;
    }
  };
  const push = (edit: EditResult, verify: VerifyResult, fixing: GateDecision | null) =>
    step("open-pr", () =>
      deps.warden.openPr({
        ...job,
        edits: [],
        setup: [],
        files: committedFiles(edit, verify),
        otherFiles: edit.otherFiles ?? [],
        fixing,
      }),
    );
  try {
    const owed = open.unpushed as { edit: EditResult; verify: VerifyResult } | null;
    const pr = owed
      ? await push(owed.edit, owed.verify, open.gate)
      : { pr: open.pr, sha: open.sha };
    const decision = await step("gate", () =>
      deps.warden.gate({ ...job, ...pr, earlier: open.gate }),
    );
    if (decision.passed) {
      const merge = await step("merge", () => deps.warden.merge({ ...job, ...pr }));
      if (!merge.merged) return;
      const report = { ...open.report, outcome: "merged" } as JobReport;
      await step("report", async () => {
        await deps.scribe.record(report);
        return report;
      });
      return;
    }
    if (!decision.handBack || open.next.edit > MAX_EDIT_PASSES) return;
    const edit = await step("edit", (attempt) =>
      deps.worker.edit({
        ...job,
        attempt,
        key: jobKey(deps.hash, job.repo, job.target, "edit", attempt),
        edits: [],
        failing: open.failing,
        issues: fixRequests(decision),
        setup: [],
      }),
    );
    const verify = await step("verify", () => deps.verifier.verify(job));
    if (verify.passed) await push(edit, verify, decision);
  } catch {
    // already in the ledger and the night log; one PR's failure must not end the night
  }
}

/**
 * Runs the first item, then a round every `everyMs` while the next one would start inside `hours`.
 * The item in flight always finishes; without `hours` there are no rounds. Past `untilMs`, the night's
 * end time, nothing new starts: not the first item, not a round.
 */
export async function runShift(
  clock: ShiftClock,
  plan: { hours?: number; everyMs: number; untilMs?: number },
  work: { first(): Promise<unknown>; round(): Promise<void> },
  log: NightLog,
): Promise<number> {
  const startMs = clock.now();
  const { hours, everyMs, untilMs } = plan;
  if (untilMs !== undefined && startMs >= untilMs) {
    await log.record({
      kind: "night",
      text: "the night's end time has passed: no new repo starts",
    });
    return 0;
  }
  await work.first();
  if (hours === undefined) return 0;
  let rounds = 0;
  while (roundFits({ startMs, nowMs: clock.now(), hours, everyMs, untilMs })) {
    await clock.sleep(everyMs);
    rounds++;
    await log.record({ kind: "night", text: `re-check round ${rounds}` });
    await work.round();
  }
  // the slot is the night's unit: a repo that settles early still holds it, so the night keeps its hours
  const rest = endOfShift(startMs, hours, untilMs) - clock.now();
  if (rest > 0) {
    await log.record({
      kind: "night",
      text: `holding the slot ${Math.round(rest / 60_000)} min until its hours end`,
    });
    await clock.sleep(rest);
  }
  await log.record({
    kind: "night",
    text: `${hours} h window closed after ${rounds} re-check rounds`,
  });
  return rounds;
}
