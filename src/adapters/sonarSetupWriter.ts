import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Worker } from "../application/ports";
import { sonarSetupFiles } from "../domain/sonarSetup";

/**
 * Writes the SonarQube scan files a task asks for into the worktree before the Worker runs,
 * so they are part of the edit and the PR whether Tirion or the stand-in does the rest.
 */
export const withSonarSetup = (
  worker: Worker,
  o: { organization: string; worktreeFor(repo: string): string },
): Worker => ({
  async edit(task) {
    const root = o.worktreeFor(task.repo);
    const files = sonarSetupFiles(o.organization, task.repo).filter((f) =>
      task.setup.includes(f.path),
    );
    await Promise.all(
      files.map(async (f) => {
        const path = join(root, f.path);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, f.content);
      }),
    );
    const result = await worker.edit(task);
    return { ...result, changed: [...new Set([...result.changed, ...files.map((f) => f.path)])] };
  },
});
