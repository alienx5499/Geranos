import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dockerNode } from "../../src/adapters/dockerNode";
import { fnmVerifier } from "../../src/adapters/fnmVerifier";
import type { RunProcess } from "../../src/adapters/process";

const dir = mkdtempSync(join(tmpdir(), "geranos-leftovers-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "p", scripts: { test: "x" } }));
writeFileSync(join(dir, "package-lock.json"), JSON.stringify({ lockfileVersion: 3, packages: {} }));

/** A runner of commands where docker lists `ids`, `npm ci` finds a stale lockfile and git tracks `tracked`. */
function verifier({ ids = "", tracked = "" }) {
  const calls: string[] = [];
  const run: RunProcess = async (argv) => {
    const line = argv.join(" ");
    calls.push(line);
    const stale = line.endsWith("npm ci --ignore-scripts");
    const out = line.includes("ps -aq") ? ids : line.includes("ls-files") ? tracked : "";
    return {
      end: { kind: "exit", code: stale ? 1 : 0 },
      ms: 1,
      stdout: out,
      stderr: stale
        ? "`npm ci` can only install packages when your package.json and package-lock.json are in sync"
        : "",
    };
  };
  return { calls, port: fnmVerifier(() => dir, { run, has: () => false, runner: dockerNode() }) };
}
const job = { repo: "o/r", target: 24 };

test("containers a killed verify left are removed before anything installs", async () => {
  const { calls, port } = verifier({ ids: "abc\ndef\n" });
  await port.verify(job);
  expect(calls.slice(1, 3)).toEqual(["docker rm -f abc", "docker rm -f def"]);
  expect(calls.findIndex((c) => c.startsWith("docker run"))).toBeGreaterThan(2);
});

test("a refreshed lockfile is handed on only when the repo tracks it", async () => {
  const relocked = async (tracked: string) =>
    (await verifier({ tracked }).port.verify(job)).relocked;
  expect(await relocked("package-lock.json\n")).toBe("package-lock.json");
  expect(await relocked("")).toBeUndefined();
});
