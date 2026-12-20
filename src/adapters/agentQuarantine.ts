import { lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isAgentConfig } from "../domain/protectedPaths";

// A dependency's own files are not the repo's config, and .git is guarded on its own.
const SKIP = new Set([".git", "node_modules"]);

/** Repo-relative agent/IDE config under `root`, top-most only; symlinks are moved, never followed. */
export async function findAgentConfig(root: string, rel = ""): Promise<string[]> {
  const entries = await readdir(join(root, rel), { withFileTypes: true }).catch(() => []);
  // sibling folders are read at once; Promise.all keeps the walk's order
  const found = await Promise.all(
    entries.map((e) => {
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (isAgentConfig(path)) return [path];
      return e.isDirectory() && !SKIP.has(e.name) ? findAgentConfig(root, path) : [];
    }),
  );
  return found.flat();
}

async function move(from: string, to: string) {
  await mkdir(dirname(to), { recursive: true });
  await rename(from, to);
}

// The agent may swap a folder for a symlink; a restore through it would delete and write outside the worktree.
async function assertRealFolders(worktree: string, path: string) {
  const folders = path.split("/").slice(0, -1);
  for (let i = 1; i <= folders.length; i++) {
    const st = await lstat(join(worktree, ...folders.slice(0, i))).catch(() => null);
    if (!st) return;
    if (!st.isDirectory())
      throw new Error(`quarantine: ${path} would be restored through a symlink; refusing`);
  }
}

/** Puts quarantined config back where it was, over any copy the agent wrote, then drops `qdir`. */
export async function restoreAgentConfig(worktree: string, qdir: string): Promise<void> {
  const paths = await findAgentConfig(qdir);
  for (const path of paths) await assertRealFolders(worktree, path);
  for (const path of paths) {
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
