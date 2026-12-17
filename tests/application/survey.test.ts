import { describe, expect, test } from "bun:test";
import type { RepoFiles } from "../../src/application/ports";
import { survey } from "../../src/application/survey";
import { cycles, fixture, TODAY } from "../support/cycles";

const repoOf = (files: Record<string, string>): RepoFiles => ({
  list: async () => Object.keys(files),
  read: async (p) => files[p] ?? "",
});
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
    expect(r.target).toBe(22);
    expect(r.deadPins).toBe(3);
    expect(r.pins.map((p) => [p.file, p.line, p.raw, p.replacement])).toEqual([
      [".nvmrc", 1, "v16.18.0", "v22"],
      ["Dockerfile", 1, "node:20-alpine", "node:22-alpine"],
      ["Dockerfile", 4, "node:20-alpine", "node:22-alpine"],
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
        replacement: "22",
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
      replacement: "^22",
    });
  });

  test("repo without pins", async () =>
    expect(await run({ "README.md": "hi" })).toEqual({
      repo: "owner/repo",
      target: 22,
      deadPins: 0,
      pins: [],
    }));
  test("empty repo", async () => expect((await run({})).pins).toEqual([]));
});
