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

// Tirion profile names a reader would not know; anything else is printed as is.
const PROVIDERS: Readonly<Record<string, string>> = { claude_code: "Claude" };

/** The PR body's and report's line on who did the work. */
export const crewLine = (b: { profile: string; model: string }) =>
  `Built by Tirion with ${PROVIDERS[b.profile] ?? b.profile} (${b.model}), run by Omega.`;

const ruleId = (rule: string) => rule.split(":").at(-1) ?? rule;

/** The first push moves the pins; a fix pass says what it fixes and cites each Sonar rule once. */
export function commitSubject(target: number, fixing?: GateDecision | null): string {
  if (!fixing) return `chore: move to node ${target}`;
  const [first] = fixing.trail.introduced;
  if (!first) return "fix: clear the failed quality gate conditions";
  const rules = [...new Set(fixing.trail.introduced.map((i) => ruleId(i.rule)))];
  const what = first.message.replace(/\.$/, "");
  return `fix: ${what.charAt(0).toLowerCase()}${what.slice(1)} (${rules.join(", ")})`;
}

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
    /** who built and ran the change, e.g. "Built by Tirion with Claude (...), run by Omega." */
    crew?: string;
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
    ...(change.crew ? [change.crew, ""] : []),
    "## Pin edits",
    "",
    "| File | Line | From | To |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    ...setupSection(change.setup ?? []),
    ...otherFilesSection(change.otherFiles ?? []),
    ...(decision ? ["## SonarQube issue trail", "", trailSection(decision), ""] : []),
    "Nothing merges until the SonarQube quality gate is OK.",
    "",
    craneFooter(),
  ].join("\n");
}
