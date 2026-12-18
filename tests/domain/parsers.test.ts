import { describe, expect, test } from "bun:test";
import { isPinFile, parsePins } from "../../src/domain/parsers";
import type { PinKind } from "../../src/domain/pin";

const pin = (file: string, kind: PinKind, line: number, raw: string, major: number) => ({
  file,
  kind,
  line,
  raw,
  major,
});

describe("isPinFile", () => {
  test.each([
    ["Dockerfile", true],
    ["api/Dockerfile.prod", true],
    ["build/app.Dockerfile", true],
    [".nvmrc", true],
    [".node-version", true],
    [".tool-versions", true],
    ["package.json", true],
    ["pkg/web/package.json", true],
    [".github/workflows/ci.yml", true],
    [".github/workflows/x.yaml", true],
    ["src/index.ts", false],
    ["docs/ci.yml", false],
    ["package-lock.json", false],
  ])("%s", (path, expected) => expect(isPinFile(path)).toBe(expected));
});

describe("dockerfile", () => {
  test("keeps every stage that pins node and skips stage references", () => {
    const src =
      "FROM node:20-alpine AS base\nFROM --platform=$BUILDPLATFORM node:20-alpine AS geoip\nFROM base AS deps\n";
    expect(parsePins("Dockerfile", src)).toEqual([
      pin("Dockerfile", "dockerfile", 1, "node:20-alpine", 20),
      pin("Dockerfile", "dockerfile", 2, "node:20-alpine", 20),
    ]);
  });
  test("ignores comments, lowercase from still counts", () => {
    const src = "# FROM node:16\nfrom node:18.19.1-slim\n";
    expect(parsePins("Dockerfile", src)).toEqual([
      pin("Dockerfile", "dockerfile", 2, "node:18.19.1-slim", 18),
    ]);
  });
  test("moving tags and variables are not pins", () =>
    expect(
      parsePins("Dockerfile", "FROM node:lts\nFROM node:latest\nFROM node:${V}\nFROM node\n"),
    ).toEqual([]));
});

describe(".nvmrc and .node-version", () => {
  test("v16.18.0", () =>
    expect(parsePins(".nvmrc", "v16.18.0\n")).toEqual([pin(".nvmrc", "nvmrc", 1, "v16.18.0", 16)]));
  test.each(["lts/*", "lts/iron", "node", "latest"])("%s is not a dead pin", (v) =>
    expect(parsePins(".nvmrc", `${v}\n`)).toEqual([]),
  );
  test("comment and blank lines before the value", () =>
    expect(parsePins(".node-version", "# pin\n\n20\n")).toEqual([
      pin(".node-version", "node-version", 3, "20", 20),
    ]));
  test("empty file", () => expect(parsePins(".nvmrc", "")).toEqual([]));
});

describe(".tool-versions", () => {
  test("nodejs 23.11.1 among other tools", () =>
    expect(parsePins(".tool-versions", "nodejs 23.11.1\npnpm 10.33.0\n")).toEqual([
      pin(".tool-versions", "tool-versions", 1, "23.11.1", 23),
    ]));
  test("accepts the node alias, first of several versions, trailing comment", () =>
    expect(parsePins(".tool-versions", "node 20.1.0 18.0.0 # old\n")).toEqual([
      pin(".tool-versions", "tool-versions", 1, "20.1.0", 20),
    ]));
  test("system and lts are not pins", () =>
    expect(parsePins(".tool-versions", "nodejs system\nnodejs lts\n")).toEqual([]));
});

describe("package.json", () => {
  const pj = (body: string) => parsePins("package.json", body);
  test("engines ranges", () => {
    expect(pj('{\n  "engines": {\n    "node": ">=18"\n  }\n}')).toEqual([
      pin("package.json", "engines", 3, ">=18", 18),
    ]);
    expect(pj('{\n  "engines": {\n    "node": "^20 || ^22"\n  }\n}')).toEqual([
      pin("package.json", "engines", 3, "^20 || ^22", 20),
    ]);
  });
  test("single-line engines", () =>
    expect(pj('{"engines": {"node": ">=20"}}')).toEqual([
      pin("package.json", "engines", 1, ">=20", 20),
    ]));
  test("node key outside engines is ignored, npm engine is ignored", () =>
    expect(
      pj('{\n  "name": "x",\n  "engines": {\n    "npm": ">=9"\n  },\n  "node": "18"\n}'),
    ).toEqual([]));
  test("@types/node in dev and prod dependencies", () =>
    expect(pj('{\n  "devDependencies": {\n    "@types/node": "^20.11.0"\n  }\n}')).toEqual([
      pin("package.json", "types-node", 3, "^20.11.0", 20),
    ]));
  test("no node fields", () => expect(pj('{"name":"x"}')).toEqual([]));
});

describe("GitHub Actions", () => {
  const wf = ".github/workflows/ci.yml";
  test("scalar, quoted and commented", () => {
    const src =
      "steps:\n  - uses: actions/setup-node@v4\n    with:\n      node-version: '20' # lts\n      node-version-file: .nvmrc\n";
    expect(parsePins(wf, src)).toEqual([pin(wf, "ci-matrix", 4, "'20'", 20)]);
  });
  test("inline matrix array", () =>
    expect(parsePins(wf, "    matrix:\n      node: [18, 20, 22]\n")).toEqual([
      pin(wf, "ci-matrix", 2, "[18, 20, 22]", 18),
    ]));
  test("block matrix list gives one pin per entry", () =>
    expect(
      parsePins(wf, "      node-version:\n        - 18\n        - 20\n        - 22\n"),
    ).toEqual([
      pin(wf, "ci-matrix", 2, "18", 18),
      pin(wf, "ci-matrix", 3, "20", 20),
      pin(wf, "ci-matrix", 4, "22", 22),
    ]));
  // Pins today's output: a `- node:` entry is read both as a list item of the key above and as a key.
  test("keys inside a block list keep their current pins and order", () =>
    expect(
      parsePins(
        wf,
        "    node:\n      - node: 18\n      - 20\n      - node:\n      - 22\n    x: 1\n      - 16\n",
      ),
    ).toEqual([
      pin(wf, "ci-matrix", 2, "node: 18", 18),
      pin(wf, "ci-matrix", 3, "20", 20),
      pin(wf, "ci-matrix", 5, "22", 22),
      pin(wf, "ci-matrix", 2, "18", 18),
      pin(wf, "ci-matrix", 5, "22", 22),
    ]));
  test("a long run of empty list keys parses in linear time", () => {
    const src = Array.from({ length: 20_000 }, () => "      - node-version:").join("\n");
    const started = performance.now();
    expect(parsePins(wf, src)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1000);
  });
  test("expressions and lts/* are not pins", () =>
    expect(
      parsePins(wf, "      node-version: ${{ matrix.node }}\n      node-version: lts/*\n"),
    ).toEqual([]));
});
