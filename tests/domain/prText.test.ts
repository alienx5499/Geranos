import { describe, expect, test } from "bun:test";
import { commitSubject, crewLine, prBody, prTitle, trailSection } from "../../src/domain/prText";
import { gateDecision, type SonarIssue } from "../../src/domain/sonar";
import { craneFooter } from "../../src/domain/splash";

const issue = (key: string): SonarIssue => ({
  key,
  rule: "r",
  severity: null,
  type: null,
  file: null,
  line: null,
  message: "m",
});
const edits = [
  { file: "Dockerfile", line: 1, raw: "node:20-alpine", replacement: "node:24-alpine" },
  { file: "package.json", line: 5, raw: "^20 || ^22", replacement: "^24" },
];

describe("prText", () => {
  test("body ends with the crane footer", () => {
    expect(prBody({ target: 24, edits }, null).endsWith(craneFooter())).toBe(true);
  });

  test("title names the target", () => expect(prTitle(24)).toBe("Move to Node 24"));

  test("body lists each pin edit, escapes pipes, and has no trail before a gate", () => {
    const body = prBody({ target: 24, edits }, null);
    expect(body).toContain("| Dockerfile | 1 | `node:20-alpine` | `node:24-alpine` |");
    expect(body).toContain("| package.json | 5 | `^20 \\|\\| ^22` | `^24` |");
    expect(body).not.toContain("## SonarQube issue trail");
    expect(body).not.toContain("Pending");
    expect(body).toContain("Nothing merges until the SonarQube quality gate is OK.");
  });

  test("body names the crew when given", () => {
    const crew = "Built by Tirion with Claude (claude-sonnet-5-5), run by Omega.";
    expect(prBody({ target: 24, edits, crew }, null).split("\n")[2]).toBe(crew);
    expect(prBody({ target: 24, edits }, null)).not.toContain("Built by");
  });

  test("trail table cites issue keys by change", () => {
    const d = gateDecision(
      { status: "ERROR", conditions: [] },
      { fixed: ["F1", "F2"], introduced: [issue("N1")], unchanged: [] },
    );
    expect(trailSection(d).split("\n")).toEqual([
      "Quality gate: **ERROR** (gate status ERROR: 0 failed conditions, 1 new issues)",
      "",
      "| Change | Count | Issue keys |",
      "| --- | --- | --- |",
      "| Fixed | 2 | `F1`, `F2` |",
      "| Introduced | 1 | `N1` |",
      "| Unchanged | 0 | none |",
    ]);
  });

  test("an OK gate says so with no reason", () =>
    expect(
      trailSection(
        gateDecision(
          { status: "OK", conditions: [] },
          { fixed: [], introduced: [], unchanged: [] },
        ),
      ).split("\n")[0],
    ).toBe("Quality gate: **OK**"));

  test("body with a decision embeds the same table", () => {
    const d = gateDecision(
      { status: "OK", conditions: [] },
      { fixed: ["F1"], introduced: [], unchanged: ["U1"] },
    );
    const body = prBody({ target: 24, edits }, d);
    expect(body).toContain(trailSection(d));
    expect(body).not.toContain("Pending");
  });
});

describe("SonarQube setup in the PR body", () => {
  test("added files are listed with what they need", () => {
    const body = prBody(
      {
        target: 24,
        edits: [],
        setup: [".github/workflows/sonarqube.yml", "sonar-project.properties"],
      },
      null,
    );
    expect(body).toContain(
      "## SonarQube analysis added\n\nThis repo had no SonarQube analysis, so this PR adds it:\n\n- `.github/workflows/sonarqube.yml`\n- `sonar-project.properties`",
    );
    expect(body).toContain("`SONAR_TOKEN` repository secret");
  });
  test("no section when nothing was added", () => {
    expect(prBody({ target: 24, edits: [], setup: [] }, null)).not.toContain("analysis added");
    expect(prBody({ target: 24, edits: [] }, null)).not.toContain("analysis added");
  });
});

describe("other files in the PR body", () => {
  test("each file the Worker changed outside the plan, with its reason", () => {
    const body = prBody(
      {
        target: 24,
        edits: [],
        otherFiles: [{ file: "package-lock.json", reason: "npm rewrote it | twice" }],
      },
      null,
    );
    expect(body).toContain(
      "## Other files the Worker changed\n\n| File | Why |\n| --- | --- |\n| package-lock.json | npm rewrote it \\| twice |",
    );
  });
  test("no section when the Worker kept to the plan", () => {
    expect(prBody({ target: 24, edits: [], otherFiles: [] }, null)).not.toContain("Other files");
  });
});

describe("commit subjects", () => {
  const red = (introduced: SonarIssue[], conditions = 0) =>
    gateDecision(
      {
        status: "ERROR",
        conditions: Array.from({ length: conditions }, () => ({
          metric: "new_bugs",
          status: "ERROR",
          actual: "1",
          threshold: "0",
        })),
      },
      { fixed: [], introduced, unchanged: [] },
    );
  const pinIssue = (key: string, rule = "githubactions:S7637"): SonarIssue => ({
    ...issue(key),
    rule,
    message: "Use full commit SHA hash for this dependency.",
  });

  test("the first push moves the pins", () =>
    expect(commitSubject(24)).toBe("chore: move to node 24"));

  test("a fix pass names what it fixes and every Sonar rule, once each", () =>
    expect(
      commitSubject(24, red([pinIssue("A"), pinIssue("B"), pinIssue("C", "typescript:S1854")])),
    ).toBe("fix: use full commit SHA hash for this dependency (S7637, S1854)"));

  test("a fix pass for failed conditions only says so", () =>
    expect(commitSubject(24, red([], 1))).toBe("fix: clear the failed quality gate conditions"));
});

describe("crew line", () => {
  test("names Tirion, the provider and model, and Omega", () => {
    expect(crewLine({ profile: "claude_code", model: "claude-sonnet-5-5" })).toBe(
      "Built by Tirion with Claude (claude-sonnet-5-5), run by Omega.",
    );
    expect(crewLine({ profile: "ollama", model: "qwen3.8" })).toBe(
      "Built by Tirion with ollama (qwen3.8), run by Omega.",
    );
  });
});
