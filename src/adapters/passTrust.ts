import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  onlyPinLinesChanged,
  outsidePaths,
  untrustedPaths,
  WORKFLOW_FILE,
} from "../domain/protectedPaths";
import { scriptsChanged } from "../domain/supplyChain";
import { safeGit } from "./agentGuard";
import type { RunProcess } from "./process";

/** What one finished agent pass touched, as the checks below need it. */
export interface PassFacts {
  worktree: string;
  /** from git status, so ignored files are not in here */
  changed: readonly string[];
  /** agent config found in the worktree after the pass, before the quarantined copies go back */
  plantedConfig: readonly string[];
  /** the asks allow-and-record let through */
  asks: readonly string[];
  /** the dead pins the Surveyor planned, so a workflow whose only change is those pins may pass */
  pins?: readonly { file: string; line: number; raw: string; replacement: string | null }[];
  /** the scan files whose text this pass was given to write */
  setup?: readonly string[];
}

const committed = async (run: RunProcess, worktree: string, path: string) =>
  (await safeGit(run, worktree, ["show", `HEAD:${path}`])) ?? "";

/**
 * Fails closed like the git-control check: a pass that touched CI, hooks, registry config, agent
 * config or anything outside the worktree, or changed a package.json "scripts" block, is not trusted.
 */
export async function assertPassTrusted(run: RunProcess, f: PassFacts): Promise<void> {
  const pinOnly: string[] = [];
  for (const path of f.changed.filter((p) => WORKFLOW_FILE.test(p))) {
    const pins = (f.pins ?? []).filter((p) => p.file === path);
    const after = await readFile(join(f.worktree, path), "utf8").catch(() => "");
    // with no pins, only setup-node wiring may differ; a brand-new workflow has no committed text and fails
    if (onlyPinLinesChanged(await committed(run, f.worktree, path), after, pins))
      pinOnly.push(path);
  }
  const bad = [
    ...new Set([
      ...untrustedPaths(f.changed, pinOnly, f.setup),
      ...f.plantedConfig,
      ...outsidePaths(f.asks, f.worktree),
    ]),
  ];
  if (bad.length)
    throw new Error(
      `tirion: the Worker touched protected paths: ${bad.join(", ")}; the pass is not trusted`,
    );
  for (const path of f.changed.filter((p) => p === "package.json" || p.endsWith("/package.json"))) {
    const after = await readFile(join(f.worktree, path), "utf8").catch(() => "");
    if (scriptsChanged(await committed(run, f.worktree, path), after))
      throw new Error(
        `tirion: the Worker changed the "scripts" block of ${path}; the pass is not trusted`,
      );
  }
}
