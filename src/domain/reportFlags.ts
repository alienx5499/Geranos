import type { RepoReport } from "./morningReport";

/** The report's honest lists: what the crew caught, and what a reader should not take on trust. */

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
// Vortex change states that checked the change; the rest (partial, stale, failed, ...) did not.
const VERIFIED: ReadonlySet<string> = new Set(["clean", "findings"]);

export function caughtLines(r: RepoReport): string[] {
  const lines: string[] = [];
  for (const t of r.tests.filter((t) => !t.passed)) {
    lines.push(
      t.failing.length
        ? `${r.repo}: the Verifier caught ${plural(t.failing.length, "failing test")} on pass ${t.attempt}: ${t.failing.join(", ")}`
        : `${r.repo}: the Verifier caught a failing test run on pass ${t.attempt} (no test names found)`,
    );
  }
  for (const { attempt, check } of r.vortex)
    if (check.findings)
      lines.push(
        `${r.repo}: Tirion's own SonarQube check found ${plural(check.findings, "finding")} on Worker pass ${attempt}`,
      );
  for (const g of r.gates) {
    if (g.introduced.length)
      lines.push(
        `${r.repo}: the gate caught ${plural(g.introduced.length, "new issue")} on pass ${g.attempt}: ${g.introduced.join(", ")}`,
      );
    if (g.failedConditions.length)
      lines.push(`${r.repo}: gate pass ${g.attempt} failed on: ${g.failedConditions.join("; ")}`);
  }
  return lines;
}

export function untrustedLines(r: RepoReport): string[] {
  const lines: string[] = [];
  const say = (text: string) => lines.push(`${r.repo}: ${text}`);
  if (r.outcome === null)
    say(
      `the run stopped before the report; last step recorded: ${r.lastStep ?? "none"}${r.failure ? `, because: ${r.failure}` : ""}`,
    );
  if (r.moves === null) say("no survey recorded, so its pins are unknown");
  const unchanged = (r.moves ?? []).filter((m) => !m.changed);
  // only once the Worker ran: a job cut off before the edit has not had its chance yet
  if (unchanged.length && r.workerPasses > 0) {
    const n = unchanged.length;
    say(
      `the Worker changed none of the files for ${plural(n, "planned pin move")} (${unchanged.map((m) => m.file).join(", ")}), so the ${n === 1 ? "move is" : "moves are"} planned, not made`,
    );
  }
  for (const d of r.deadLeft)
    say(
      `${d.file}:${d.line} \`${d.raw}\` is on dead Node but Geranos has no rewrite for it, so it was left alone`,
    );
  if (r.moves?.length && r.tests.length === 0)
    say("pins were planned but no test run was recorded");
  for (const t of r.tests)
    if (!t.passed && t.failing.length === 0)
      say(`test pass ${t.attempt} failed but no test names were found in the output`);
  for (const g of r.gates)
    if (g.status === "NONE")
      say(
        `gate pass ${g.attempt} had no result (status NONE), so code quality after the change is unknown`,
      );
  for (const { attempt, check } of r.vortex)
    if (!VERIFIED.has(check.changeStatus ?? "") || check.coverageIncomplete)
      say(
        `Tirion's own SonarQube check could not vouch for Worker pass ${attempt} (status ${check.changeStatus ?? "unknown"}${check.coverageIncomplete ? ", coverage incomplete" : ""})`,
      );
  if (r.asks.length)
    say(
      `Tirion was allowed ${plural(r.asks.length, "request")} with nobody there to approve: ${r.asks.join("; ")}`,
    );
  if (r.newPackages.length)
    say(
      `the install added ${plural(r.newPackages.length, "package")} the old lockfile did not have; review them: ${r.newPackages.join(", ")}`,
    );
  if (r.merge && !r.merge.merged) say(`not merged: ${r.merge.reason ?? "no reason recorded"}`);
  return lines;
}
