/** A file the Worker changed outside the planned pin moves and setup files, and why. */
export interface OtherFile {
  file: string;
  reason: string;
}

export const NO_REASON = "no reason given";
const MAX_REASON = 200;
// `- path: reason`, `* \`path\` - reason` or `- path — reason`, as the Worker prompt asks for
const NOTE = /^\s*[-*]\s*`?([^`\s:]+)`?\s*(?::|\s-|\s—)\s*(.+)$/;
const NEWLINE = /\r?\n/;

const cut = (text: string) =>
  text.length <= MAX_REASON ? text : `${text.slice(0, MAX_REASON - 3)}...`;

/** Changed files outside `planned`, each with the reason the Worker's final message gave for it. */
export function otherFiles(
  changed: readonly string[],
  planned: readonly string[],
  finalText: string,
): OtherFile[] {
  const reasons = new Map<string, string>();
  for (const line of finalText.split(NEWLINE)) {
    const m = NOTE.exec(line);
    if (m?.[1] && m[2]) reasons.set(m[1], cut(m[2].trim()));
  }
  const inPlan = new Set(planned);
  return changed
    .filter((f) => !inPlan.has(f))
    .map((file) => ({ file, reason: reasons.get(file) ?? NO_REASON }));
}
