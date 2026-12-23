import { describe, expect, test } from "bun:test";
import {
  isSonarSetup,
  mayHoldSonarSetup,
  projectKey,
  SONAR_SETUP_PATHS,
  setupDrift,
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
    const files = sonarSetupFiles("night", "acme/api", 24);
    expect(files.map((f) => f.path)).toEqual([...SONAR_SETUP_PATHS]);
    const [workflow, properties] = files.map((f) => f.content);
    expect(workflow).toContain("branches: [main, master]");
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
      "sonar.organization=night\nsonar.projectKey=night_api\n# the scan job fails when the quality gate fails, so the PR check turns red\nsonar.qualitygate.wait=true\n# written by the coverage job, so changed lines count as covered when the tests run them\nsonar.javascript.lcov.reportPaths=sonar-coverage/lcov.info\n# test files are still scanned for issues, but they are not code that needs tests of its own\nsonar.coverage.exclusions=**/test/**,**/tests/**,**/__test__/**,**/__tests__/**,**/*.test.*,**/*.spec.*\n",
    );
    for (const f of files) expect(isSonarSetup(f.path, f.content)).toBe(true);
  });

  test("the repo's own tests run with coverage, in a job that never holds the Sonar token", () => {
    const workflow = sonarSetupFiles("night", "acme/api", 24)[0]?.content ?? "";
    const [coverage = "", scan = ""] = workflow.split("\n  sonarqube:\n");
    expect(coverage).toContain("node-version: 24\n");
    expect(coverage).toContain("c8 --reporter=lcovonly --reports-dir=sonar-coverage npm test");
    expect(coverage).not.toContain("secrets.");
    // SonarQube rules S6505 and S8264: no install scripts, and permissions only on the job that needs them
    for (const install of coverage.match(/(?:npm|pnpm|yarn) (?:install|ci)\b[^\n&;]*/g) ?? [])
      expect(install).toContain("--ignore-scripts");
    expect(workflow).toContain("\npermissions: {}\n");
    expect(scan).toContain("needs: coverage");
    expect(scan).toContain("name: sonar-coverage");
    expect(scan).not.toContain("npm ");
    // no report is no excuse: the scan still runs, and the gate reads the coverage as 0
    expect(scan).toContain("if: ${{ !cancelled() }}");
  });

  test("setup drift: a file missing or different from what Geranos asked for", () => {
    const want = [
      { path: "a.yml", content: "x: 1\n" },
      { path: "b.properties", content: "k=v\n" },
    ];
    expect(setupDrift(want, { "a.yml": "x: 1\n", "b.properties": "k=v\n" })).toEqual([]);
    // a missing final newline is the same file
    expect(setupDrift(want, { "a.yml": "x: 1", "b.properties": "k=v\n\n" })).toEqual([]);
    expect(setupDrift(want, { "a.yml": "x: 2\n", "b.properties": null })).toEqual([
      "a.yml",
      "b.properties",
    ]);
  });
});
