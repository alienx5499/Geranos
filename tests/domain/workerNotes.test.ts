import { describe, expect, test } from "bun:test";
import { NO_REASON, otherFiles } from "../../src/domain/workerNotes";

const planned = ["Dockerfile", ".nvmrc", "sonar-project.properties"];

describe("otherFiles", () => {
  test("only files outside the plan, each with the reason the Worker gave", () => {
    const text = [
      "Moved the pins.",
      "Other files:",
      "- package-lock.json: npm rewrote it when I ran npm install",
      "* `src/server.js` - replaced a removed Buffer API",
    ].join("\n");
    expect(
      otherFiles(["Dockerfile", "package-lock.json", "src/server.js", ".nvmrc"], planned, text),
    ).toEqual([
      { file: "package-lock.json", reason: "npm rewrote it when I ran npm install" },
      { file: "src/server.js", reason: "replaced a removed Buffer API" },
    ]);
  });

  test("a file the Worker changed but did not explain says so", () => {
    expect(otherFiles(["test/new.test.js"], planned, "done")).toEqual([
      { file: "test/new.test.js", reason: NO_REASON },
    ]);
  });

  test("a file listed but not changed is left out; nothing outside the plan gives nothing", () => {
    expect(otherFiles(["Dockerfile"], planned, "- README.md: tidied")).toEqual([]);
  });

  test("a reason longer than one line is cut", () => {
    const [note] = otherFiles(["a.js"], [], `- a.js: ${"x".repeat(300)}`);
    expect(note?.reason).toHaveLength(200);
    expect(note?.reason.endsWith("...")).toBe(true);
  });
});
