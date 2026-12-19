import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProcessResult, RunProcess } from "../../src/adapters/process";

const root = mkdtempSync(join(tmpdir(), "geranos-verify-"));
// shared by several test files, so it goes when the test process ends, not after the first file
process.on("exit", () => rmSync(root, { recursive: true, force: true }));

let n = 0;
export function repo(files: Record<string, string>): string {
  const dir = join(root, `r${++n}`);
  mkdirSync(dir);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}
export const WITH_TEST = JSON.stringify({ scripts: { test: "vitest run" } });

export const exit = (code: number, stdout = "", stderr = ""): ProcessResult => ({
  end: { kind: "exit", code },
  ms: 5,
  stdout,
  stderr,
});
/** Fake process runner: answers by step in call order and records argv and cwd. */
export function fake(results: ProcessResult[], onCall?: (argv: string[]) => void) {
  const calls: { argv: string[]; cwd: string; env?: Record<string, string> }[] = [];
  const run: RunProcess = async (argv, o) => {
    calls.push({ argv, cwd: o.cwd, env: o.env });
    onCall?.(argv);
    return results[calls.length - 1] ?? exit(0);
  };
  return { run, calls };
}
const has =
  (...bins: string[]) =>
  (bin: string) =>
    bins.includes(bin);
export const opts = (run: RunProcess, bins = ["pnpm", "yarn", "bun"]) => ({
  run,
  fnm: "fnm",
  has: has(...bins),
});
