import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { tirionWritesSonarSetup } from "../../src/adapters/sonarSetupWriter";
import type { EditTask, Worker } from "../../src/application/ports";
import { sonarSetupFiles } from "../../src/domain/sonarSetup";
import { task as tirionTask } from "../support/tirionTask";

const dir = mkdtempSync(join(tmpdir(), "geranos-setup-check-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const task = (setup: string[]): EditTask => ({ ...tirionTask, repo: "acme/api", setup });
const files = sonarSetupFiles("night", "acme/api", tirionTask.target);

/** A Worker that writes whatever `write` returns for each setup file it was handed. */
const writer =
  (root: string, write: (path: string, content: string) => string | null, seen: EditTask[]) =>
  (): Worker => ({
    async edit(t) {
      seen.push(t);
      for (const f of t.setupFiles ?? []) {
        const text = write(f.path, f.content);
        if (text === null) continue;
        mkdirSync(dirname(join(root, f.path)), { recursive: true });
        writeFileSync(join(root, f.path), text);
      }
      return { changed: ["package.json"] };
    },
  });

describe("tirionWritesSonarSetup", () => {
  test("hands the setup files to the Worker and accepts them when written as given", async () => {
    const root = mkdtempSync(join(dir, "ok-"));
    const seen: EditTask[] = [];
    const w = tirionWritesSonarSetup(writer(root, (_, c) => c, seen)(), {
      organization: "night",
      worktreeFor: () => root,
    });
    const out = await w.edit(task(files.map((f) => f.path)));
    expect(seen[0]?.setupFiles).toEqual(files);
    expect(out.changed).toEqual(["package.json", ...files.map((f) => f.path)]);
  });

  test("a pass that skips or changes a setup file is not trusted", async () => {
    const root = mkdtempSync(join(dir, "bad-"));
    const w = tirionWritesSonarSetup(
      writer(root, (p, c) => (p === "sonar-project.properties" ? null : `${c}# extra\n`), [])(),
      { organization: "night", worktreeFor: () => root },
    );
    await expect(w.edit(task(files.map((f) => f.path)))).rejects.toThrow(
      "tirion: the Worker did not write the SonarQube setup files as given: .github/workflows/sonarqube.yml, sonar-project.properties",
    );
  });

  test("no setup asked: the task goes through untouched", async () => {
    const seen: EditTask[] = [];
    const w = tirionWritesSonarSetup(writer(dir, (_, c) => c, seen)(), {
      organization: "night",
      worktreeFor: () => dir,
    });
    expect((await w.edit(task([]))).changed).toEqual(["package.json"]);
    expect(seen[0]?.setupFiles).toBeUndefined();
  });

  test("Tirion writes nothing outside the setup it was asked for", async () => {
    const root = mkdtempSync(join(dir, "one-"));
    writeFileSync(join(root, "keep.txt"), "x");
    const seen: EditTask[] = [];
    const w = tirionWritesSonarSetup(writer(root, (_, c) => c, seen)(), {
      organization: "night",
      worktreeFor: () => root,
    });
    await w.edit(task(["sonar-project.properties"]));
    expect(seen[0]?.setupFiles?.map((f) => f.path)).toEqual(["sonar-project.properties"]);
  });
});
