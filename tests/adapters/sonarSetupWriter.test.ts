import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withSonarSetup } from "../../src/adapters/sonarSetupWriter";
import type { EditTask, Worker } from "../../src/application/ports";

const dir = mkdtempSync(join(tmpdir(), "geranos-setup-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const task = (setup: string[]): EditTask => ({
  repo: "acme/api",
  target: 24,
  attempt: 1,
  key: "k",
  edits: [],
  failing: [],
  issues: [],
  setup,
});

describe("withSonarSetup", () => {
  test("writes the asked files before the Worker runs and lists them once as changed", async () => {
    const root = mkdtempSync(join(dir, "wt-"));
    const seen: string[] = [];
    const inner: Worker = {
      edit: async () => {
        seen.push(readFileSync(join(root, "sonar-project.properties"), "utf8"));
        return { changed: ["Dockerfile", "sonar-project.properties"], asks: ["a"] };
      },
    };
    const w = withSonarSetup(inner, { organization: "night", worktreeFor: () => root });
    const out = await w.edit(task([".github/workflows/sonarqube.yml", "sonar-project.properties"]));
    expect(seen[0]).toContain("sonar.projectKey=night_api");
    expect(readFileSync(join(root, ".github/workflows/sonarqube.yml"), "utf8")).toContain(
      "sonarqube-scan-action",
    );
    expect(out).toEqual({
      changed: ["Dockerfile", "sonar-project.properties", ".github/workflows/sonarqube.yml"],
      asks: ["a"],
    });
  });

  test("only the files the task names; none when the repo already has analysis", async () => {
    const root = mkdtempSync(join(dir, "wt-"));
    const w = withSonarSetup(
      { edit: async () => ({ changed: [] }) },
      { organization: "night", worktreeFor: () => root },
    );
    expect(await w.edit(task([]))).toEqual({ changed: [] });
    expect(await w.edit(task(["sonar-project.properties"]))).toEqual({
      changed: ["sonar-project.properties"],
    });
    expect(() => readFileSync(join(root, ".github/workflows/sonarqube.yml"))).toThrow();
  });
});
