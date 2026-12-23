import type { EditResult, VerifyResult } from "./ports";

/**
 * What the Warden commits: the edit's files plus the lockfile the test run had to refresh. The Worker
 * has no network, so it cannot refresh the lockfile itself; left out, `npm ci` fails on the merged branch.
 */
export const committedFiles = (edit: EditResult, verify?: VerifyResult | null): string[] => [
  ...new Set([...edit.changed, ...(verify?.relocked ? [verify.relocked] : [])]),
];
