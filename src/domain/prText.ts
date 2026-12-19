import type { Pin } from "./pin";
import type { GateDecision } from "./sonar";
import { craneFooter } from "./splash";
import type { OtherFile } from "./workerNotes";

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

function setupSection(setup: readonly string[]): string[] {
  if (setup.length === 0) return [];
  return [
    "## SonarQube analysis added",
    "",
    "This repo had no SonarQube analysis, so this PR adds it:",
    "",
    ...setup.map((p) => `- \`${p}\``),
    "",
    "The scan needs a `SONAR_TOKEN` repository secret and the project imported in SonarQube Cloud.",
    "",
  ];
}

function otherFilesSection(files: readonly OtherFile[]): string[] {
  if (files.length === 0) return [];
  return [
    "## Other files the Worker changed",
    "",
    "| File | Why |",
    "| --- | --- |",
    ...files.map((f) => `| ${cell(f.file)} | ${cell(f.reason)} |`),
    "",
  ];
}

export function prBody(
  change: {
    target: number;
    edits: readonly PinEdit[];
    setup?: readonly string[];
    otherFiles?: readonly OtherFile[];
  },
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
    ...setupSection(change.setup ?? []),
    ...otherFilesSection(change.otherFiles ?? []),
    "## SonarQube issue trail",
    "",
    decision
      ? trailSection(decision)
      : "Pending: the Warden posts the trail on this PR after each SonarQube analysis.",
    "",
    "Nothing merges until the SonarQube quality gate is OK.",
    "",
    craneFooter(),
  ].join("\n");
}
