import type { Pin } from "./pin";
import type { GateDecision } from "./sonar";

export type PinEdit = Pick<Pin, "file" | "line" | "raw"> & { replacement: string | null };

// A pipe inside a cell would split the Markdown table row.
export const cell = (text: string) => text.replaceAll("|", "\\|");
const keys = (list: readonly string[]) =>
  list.length ? list.map((k) => `\`${cell(k)}\``).join(", ") : "none";

export const prTitle = (target: number) => `Move to Node ${target}`;

/** Gate verdict plus the issues fixed, introduced and unchanged, cited by SonarQube issue key. */
export function trailSection(d: GateDecision): string {
  const { fixed, introduced, unchanged } = d.trail;
  return [
    `Quality gate: **${d.status}**${d.reason ? ` (${d.reason})` : ""}`,
    "",
    "| Change | Count | Issue keys |",
    "| --- | --- | --- |",
    `| Fixed | ${fixed.length} | ${keys(fixed)} |`,
    `| Introduced | ${introduced.length} | ${keys(introduced.map((i) => i.key))} |`,
    `| Unchanged | ${unchanged.length} | ${keys(unchanged)} |`,
  ].join("\n");
}

export function prBody(
  change: { target: number; edits: readonly PinEdit[] },
  decision: GateDecision | null,
): string {
  const rows = change.edits.map(
    (e) =>
      `| ${cell(e.file)} | ${e.line} | \`${cell(e.raw)}\` | \`${cell(e.replacement ?? e.raw)}\` |`,
  );
  return [
    `Geranos moves this repo off end-of-life Node to Node ${change.target}. The repo's own tests passed on Node ${change.target} before this PR was opened.`,
    "",
    "## Pin edits",
    "",
    "| File | Line | From | To |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    "## SonarQube issue trail",
    "",
    decision
      ? trailSection(decision)
      : "Pending: the Warden posts the trail on this PR after each SonarQube analysis.",
    "",
    "Nothing merges until the SonarQube quality gate is OK.",
  ].join("\n");
}
