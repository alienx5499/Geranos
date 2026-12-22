import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { EditTask, Worker } from "../application/ports";
import { setupDrift, sonarSetupFiles } from "../domain/sonarSetup";

interface SetupOptions {
  organization: string;
  worktreeFor(repo: string): string;
}

const filesFor = (o: SetupOptions, task: EditTask) =>
  sonarSetupFiles(o.organization, task.repo, task.target).filter((f) =>
    task.setup.includes(f.path),
  );

const withSetupChanged = (changed: string[], files: readonly { path: string }[]) => [
  ...new Set([...changed, ...files.map((f) => f.path)]),
];

/**
 * Tirion writes the SonarQube scan files itself: they go into its prompt as text, and a pass that
 * leaves one missing or different is not trusted, so a scan workflow never carries an agent's own lines.
 */
export const tirionWritesSonarSetup = (worker: Worker, o: SetupOptions): Worker => ({
  async edit(task) {
    const files = filesFor(o, task);
    if (!files.length) return worker.edit(task);
    const result = await worker.edit({ ...task, setupFiles: files });
    const root = o.worktreeFor(task.repo);
    const found = Object.fromEntries(
      await Promise.all(
        files.map(
          async (f) =>
            [f.path, await readFile(join(root, f.path), "utf8").catch(() => null)] as const,
        ),
      ),
    );
    const drift = setupDrift(files, found);
    if (drift.length)
      throw new Error(
        `tirion: the Worker did not write the SonarQube setup files as given: ${drift.join(", ")}`,
      );
    return { ...result, changed: withSetupChanged(result.changed, files) };
  },
});

/**
 * For the stand-in Worker, which edits nothing: Geranos writes the scan files into the worktree
 * itself, so a dry run's PR has them too.
 */
export const withSonarSetup = (worker: Worker, o: SetupOptions): Worker => ({
  async edit(task) {
    const files = filesFor(o, task);
    await Promise.all(
      files.map(async (f) => {
        const path = join(o.worktreeFor(task.repo), f.path);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, f.content);
      }),
    );
    const result = await worker.edit(task);
    return { ...result, changed: withSetupChanged(result.changed, files) };
  },
});
