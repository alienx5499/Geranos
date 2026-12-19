import { lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isAgentConfig } from "../domain/protectedPaths";

// A dependency's own files are not the repo's config, and .git is guarded on its own.
const SKIP = new Set([".git", "node_modules"]);

/** Repo-relative agent/IDE config under `root`, top-most only; symlinks are moved, never followed. */
export async function findAgentConfig(root: string, rel = ""): Promise<string[]> {
  const found: string[] = [];
  for (const e of await readdir(join(root, rel), { withFileTypes: true }).catch(() => [])) {
    const path = rel ? `${rel}/${e.name}` : e.name;
    if (isAgentConfig(path)) found.push(path);
    else if (e.isDirectory() && !SKIP.has(e.name))
      found.push(...(await findAgentConfig(root, path)));
  }
  return found;
}

async function move(from: string, to: string) {
  await mkdir(dirname(to), { recursive: true });
  await rename(from, to);
}

/** Puts quarantined config back where it was, over any copy the agent wrote, then drops `qdir`. */
export async function restoreAgentConfig(worktree: string, qdir: string): Promise<void> {
  for (const path of await findAgentConfig(qdir)) {
    const dest = join(worktree, path);
    if (await lstat(dest).catch(() => null)) await rm(dest, { recursive: true, force: true });
    await move(join(qdir, path), dest);
  }
  await rm(qdir, { recursive: true, force: true });
}

/**
 * Moves agent/IDE config out of the worktree to `qdir` (same volume, so `rename` keeps every byte)
 * before an agent pass. Anything a killed earlier pass left in `qdir` goes back first.
 */
export async function quarantineAgentConfig(worktree: string, qdir: string): Promise<string[]> {
  await restoreAgentConfig(worktree, qdir);
  const paths = await findAgentConfig(worktree);
  for (const path of paths) await move(join(worktree, path), join(qdir, path));
  return paths;
}
