import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFiles } from "../../src/adapters/runFiles";
import { renderHtml } from "../../src/domain/reportHtml";
import { renderMarkdown } from "../../src/domain/reportMarkdown";
import { REPORT } from "../support/morning";

const dir = mkdtempSync(join(tmpdir(), "geranos-runs-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("runFiles", () => {
  test("writes <date>.md, .html and .json, creating the directory", async () => {
    const runs = join(dir, "nested", "runs");
    const paths = await runFiles(runs).publish(REPORT);
    expect(paths).toEqual(["md", "html", "json"].map((ext) => join(runs, `2026-12-18.${ext}`)));
    expect(readFileSync(paths[0]!, "utf8")).toBe(renderMarkdown(REPORT));
    expect(readFileSync(paths[1]!, "utf8")).toBe(renderHtml(REPORT));
    expect(JSON.parse(readFileSync(paths[2]!, "utf8"))).toEqual(REPORT);
  });

  test("a second run the same day replaces the files", async () => {
    const runs = join(dir, "again");
    await runFiles(runs).publish({ ...REPORT, target: 22 });
    const [, , json] = await runFiles(runs).publish(REPORT);
    expect(JSON.parse(readFileSync(json!, "utf8")).target).toBe(24);
  });
});
