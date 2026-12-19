import { describe, expect, test } from "bun:test";
import {
  isSonarSetup,
  mayHoldSonarSetup,
  projectKey,
  SONAR_SETUP_PATHS,
  sonarSetupFiles,
} from "../../src/domain/sonarSetup";

describe("sonarSetup", () => {
  test("project key is <organization>_<repo name>", () =>
    expect(projectKey("night", "acme/api")).toBe("night_api"));

  test("which files can say the repo already runs SonarQube", () => {
    expect(mayHoldSonarSetup("sonar-project.properties")).toBe(true);
    expect(mayHoldSonarSetup(".github/workflows/ci.yml")).toBe(true);
    expect(mayHoldSonarSetup(".github/workflows/ci.yaml")).toBe(true);
    expect(mayHoldSonarSetup(".github/workflows/nested/ci.yml")).toBe(false);
    expect(mayHoldSonarSetup("x/.github/workflows/ci.yml")).toBe(false);
    expect(mayHoldSonarSetup("app/sonar-project.properties")).toBe(false);
    expect(mayHoldSonarSetup(".github/workflows/ci.json")).toBe(false);
  });

  test("properties always count; a workflow counts when it mentions sonar", () => {
    expect(isSonarSetup("sonar-project.properties", "")).toBe(true);
    expect(isSonarSetup(".github/workflows/ci.yml", "uses: SonarSource/x")).toBe(true);
    expect(isSonarSetup(".github/workflows/ci.yml", "run: npm test")).toBe(false);
    expect(isSonarSetup("README.md", "sonar")).toBe(false);
  });

  test("the files: a pinned scan on main and PRs, and the project's key and org", () => {
    const files = sonarSetupFiles("night", "acme/api");
    expect(files.map((f) => f.path)).toEqual([...SONAR_SETUP_PATHS]);
    const [workflow, properties] = files.map((f) => f.content);
    expect(workflow).toContain("branches: [main]");
    expect(workflow).toContain("pull_request:");
    expect(workflow).toContain("fetch-depth: 0");
    // SonarQube rule S7637: third-party actions pinned to a full commit SHA
    expect(workflow).toContain(
      "uses: SonarSource/sonarqube-scan-action@70bad232163b09d998ea0707ee80c0ec80798c16 # v8.5.1",
    );
    expect(workflow).toContain(
      "uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
    );
    for (const line of (workflow ?? "").split("\n").filter((l) => l.includes("uses:")))
      expect(line).toMatch(/@[0-9a-f]{40} /);
    expect(workflow).toContain("SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}");
    expect(properties).toBe(
      "sonar.organization=night\nsonar.projectKey=night_api\n# the scan job fails when the quality gate fails, so the PR check turns red\nsonar.qualitygate.wait=true\n",
    );
    for (const f of files) expect(isSonarSetup(f.path, f.content)).toBe(true);
  });
});
