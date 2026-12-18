import { describe, expect, test } from "bun:test";
import { survey } from "../../src/application/survey";
import { cycles, fixture, repoOf, TODAY } from "../support/cycles";

const run = (files: Record<string, string>) =>
  survey({ files: repoOf(files), cycles: { fetch: async () => cycles } }, "owner/repo", TODAY);

describe("survey", () => {
  test("wr.do shapes: two dockerfile stages and a v16 nvmrc", async () => {
    const r = await run({
      Dockerfile: fixture("wr.do/Dockerfile"),
      ".nvmrc": fixture("wr.do/.nvmrc"),
      "src/app.ts": "FROM node:14",
    });
    expect(r.repo).toBe("owner/repo");
    expect(r.target).toBe(24);
    expect(r.deadPins).toBe(3);
    expect(r.pins.map((p) => [p.file, p.line, p.raw, p.replacement])).toEqual([
      [".nvmrc", 1, "v16.18.0", "v24"],
      ["Dockerfile", 1, "node:20-alpine", "node:24-alpine"],
      ["Dockerfile", 4, "node:20-alpine", "node:24-alpine"],
    ]);
  });

  test("express-typescript: node 23 is dead", async () => {
    const r = await run({ ".tool-versions": fixture("express-typescript/.tool-versions") });
    expect(r.pins).toEqual([
      {
        file: ".tool-versions",
        kind: "tool-versions",
        line: 1,
        raw: "23.11.1",
        major: 23,
        dead: true,
        replacement: "24",
      },
    ]);
    expect(r.deadPins).toBe(1);
  });

  test("live pins are reported but not planned", async () => {
    const r = await run({
      ".nvmrc": "22\n",
      "package.json": '{"engines":{"node":"^20 || ^22"}}',
      ".node-version": "lts/*",
    });
    expect(r.deadPins).toBe(1);
    expect(r.pins.find((p) => p.kind === "nvmrc")).toMatchObject({
      dead: false,
      replacement: null,
    });
    expect(r.pins.find((p) => p.kind === "engines")).toMatchObject({
      dead: true,
      replacement: "^24",
    });
  });

  test("repo without pins", async () =>
    expect(await run({ "README.md": "hi" })).toEqual({
      repo: "owner/repo",
      target: 24,
      deadPins: 0,
      pins: [],
      sonarConfigured: false,
    }));
  test("empty repo", async () => expect((await run({})).pins).toEqual([]));

  test("a workflow read for pins is not read again for the sonar check", async () => {
    const files = repoOf({ ".github/workflows/ci.yml": "steps:\n  - run: npm test\n" });
    const read = files.read;
    const seen: string[] = [];
    files.read = (p) => {
      seen.push(p);
      return read(p);
    };
    await survey({ files, cycles: { fetch: async () => cycles } }, "owner/repo", TODAY);
    expect(seen).toEqual([".github/workflows/ci.yml"]);
  });

  test.each([
    [{ "sonar-project.properties": "sonar.projectKey=o_r\n" }, true],
    [
      { ".github/workflows/ci.yml": "steps:\n  - uses: SonarSource/sonarqube-scan-action@v8\n" },
      true,
    ],
    [{ ".github/workflows/ci.yml": "steps:\n  - run: npm test\n" }, false],
    [{ "docs/sonar.yml": "sonar" }, false],
  ])("SonarQube already set up: %o -> %p", async (files, configured) =>
    expect((await run(files)).sonarConfigured).toBe(configured),
  );
});
