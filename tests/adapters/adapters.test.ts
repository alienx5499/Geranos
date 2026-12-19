import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { endoflifeCycles, toNodeCycles } from "../../src/adapters/endoflife";
import { fsRepoFiles } from "../../src/adapters/fsRepoFiles";
import { fixture } from "../support/cycles";

describe("endoflife adapter", () => {
  test("the request carries a timeout, so a hung server cannot hold the night", async () => {
    let signal: AbortSignal | null | undefined;
    const f = (async (_: string, init?: RequestInit) => {
      signal = init?.signal;
      return new Response("[]");
    }) as unknown as typeof fetch;
    await endoflifeCycles(f).fetch();
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  test("maps the saved response", () => {
    const c = toNodeCycles(JSON.parse(fixture("nodejs-cycles.json")));
    expect(c.find((x) => x.cycle === 20)).toEqual({
      cycle: 20,
      eol: "2026-04-30",
      lts: "2023-10-24",
    });
    expect(c.find((x) => x.cycle === 25)?.lts).toBeNull();
  });
  test("skips non-numeric cycles like 0.12", () =>
    expect(
      toNodeCycles([
        { cycle: "0.12", eol: "2016-12-31", lts: false },
        { cycle: "4", eol: false, lts: false },
      ]).map((x) => x.cycle),
    ).toEqual([4]));
  test("fetches from the node endpoint", async () => {
    let url = "";
    const f = (async (u: string) => {
      url = u;
      return new Response(fixture("nodejs-cycles.json"));
    }) as unknown as typeof fetch;
    expect((await endoflifeCycles(f).fetch()).length).toBeGreaterThan(10);
    expect(url).toBe("https://endoflife.date/api/nodejs.json");
  });
  test("fails loudly on http errors and bad bodies", async () => {
    await expect(
      endoflifeCycles(
        (async () => new Response("no", { status: 503 })) as unknown as typeof fetch,
      ).fetch(),
    ).rejects.toThrow("503");
    await expect(
      endoflifeCycles((async () => new Response("{}")) as unknown as typeof fetch).fetch(),
    ).rejects.toThrow();
  });
});

describe("fsRepoFiles", () => {
  let dir = "";
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "geranos-"));
    mkdirSync(join(dir, "a/node_modules/x"), { recursive: true });
    mkdirSync(join(dir, ".git"));
    writeFileSync(join(dir, ".nvmrc"), "20\n");
    writeFileSync(join(dir, "a/package.json"), "{}");
    writeFileSync(join(dir, "a/node_modules/x/package.json"), "{}");
    writeFileSync(join(dir, ".git/config"), "");
    mkdirSync(join(dir, "deep/node_modules/.bin"), { recursive: true });
    writeFileSync(join(dir, "deep/node_modules/.bin/x"), "");
    symlinkSync(".nvmrc", join(dir, "link"));
    symlinkSync("a", join(dir, "linked-dir"));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test("lists files, skipping node_modules, .git and symlinks", async () =>
    expect((await fsRepoFiles(dir).list()).sort()).toEqual([".nvmrc", "a/package.json"]));
  test("reads utf8", async () => expect(await fsRepoFiles(dir).read(".nvmrc")).toBe("20\n"));
  test("reading a missing file rejects", async () =>
    expect(fsRepoFiles(dir).read("nope")).rejects.toThrow());
});
