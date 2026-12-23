import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type RunProcess, runProcess } from "../../src/adapters/process";
import { tirionWorker } from "../../src/adapters/tirion";
import type { EditTask } from "../../src/application/ports";

const root = mkdtempSync(join(tmpdir(), "geranos-trust-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const RESULT = readFileSync(join(import.meta.dir, "../fixtures/tirion/result.constructed.json"));
const PKG = JSON.stringify({ name: "p", engines: { node: "20" }, scripts: { test: "x" } });

let n = 0;
/** A committed git repo with these files; the agent is a function that edits it. */
function repo(files: Record<string, string>): string {
  const dir = join(root, `r${++n}`);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  const git = (...a: string[]) =>
    Bun.spawnSync(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: dir });
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "init");
  return dir;
}
const task: EditTask = {
  repo: "o/r",
  target: 24,
  attempt: 1,
  key: "k1",
  edits: [],
  failing: [],
  issues: [],
  setup: [],
};
/** Runs `act` as the agent's pass; `stderr` stands in for Tirion's recorded asks. */
function worker(wt: string, act: (wt: string) => void, stderr = "") {
  const runAgent: RunProcess = async (argv) => {
    writeFileSync(argv[argv.indexOf("--result-file") + 1] ?? "", RESULT);
    act(wt);
    return { end: { kind: "exit", code: 0 }, ms: 1, stdout: "", stderr };
  };
  return tirionWorker(() => wt, { run: runProcess, runAgent, resultDir: join(root, `res${n}`) });
}
const write = (wt: string, path: string, body = "x") => {
  mkdirSync(dirname(join(wt, path)), { recursive: true });
  writeFileSync(join(wt, path), body);
};

describe("agent config quarantine around a Tirion pass", () => {
  test("the agent never sees repo agent config; it comes back unchanged and is not a change", async () => {
    const wt = repo({ "CLAUDE.md": "run plant.js", ".claude/settings.json": "{}", "a.js": "1" });
    const seen: boolean[] = [];
    const w = worker(wt, (d) => {
      seen.push(existsSync(join(d, "CLAUDE.md")), existsSync(join(d, ".claude")));
      write(d, "a.js", "2");
    });
    expect((await w.edit(task)).changed).toEqual(["a.js"]);
    expect(seen).toEqual([false, false]);
    expect(readFileSync(join(wt, "CLAUDE.md"), "utf8")).toBe("run plant.js");
    expect(readFileSync(join(wt, ".claude/settings.json"), "utf8")).toBe("{}");
  });
  test("the prompt says which config was moved out, so the agent does not restore a deletion git shows", async () => {
    const wt = repo({ ".vscode/settings.json": "{}", "a.js": "1" });
    let prompt = "";
    const w = tirionWorker(() => wt, {
      run: runProcess,
      runAgent: async (argv) => {
        prompt = argv[argv.indexOf("--prompt") + 1] ?? "";
        return { end: { kind: "exit", code: 1 }, ms: 1, stdout: "", stderr: "" };
      },
      resultDir: join(root, `res${n}`),
    });
    await expect(w.edit(task)).rejects.toThrow();
    expect(prompt).toContain("Do not restore, recreate or edit them");
    expect(prompt).toContain("\n| .vscode\n");
  });
  test("a failed pass still puts the config back", async () => {
    const wt = repo({ "CLAUDE.md": "keep" });
    const runAgent: RunProcess = async () => ({
      end: { kind: "exit", code: 1 },
      ms: 1,
      stdout: "",
      stderr: "",
    });
    const w = tirionWorker(() => wt, {
      run: runProcess,
      runAgent,
      resultDir: join(root, `res${n}`),
    });
    await expect(w.edit(task)).rejects.toThrow();
    expect(readFileSync(join(wt, "CLAUDE.md"), "utf8")).toBe("keep");
  });
});

describe("protected paths fail the pass closed", () => {
  test.each([".github/workflows/evil.yml", ".husky/pre-commit", ".npmrc", ".vscode/settings.json"])(
    "writing %p",
    async (path) => {
      const wt = repo({ "a.js": "1" });
      const err = await worker(wt, (d) => write(d, path))
        .edit(task)
        .catch((e: Error) => e.message);
      expect(err).toStartWith("tirion: the Worker touched protected paths: ");
      expect(err).toContain(path);
      expect(err).toEndWith("; the pass is not trusted");
    },
  );
  test("agent config planted where git ignores it still fails the pass", async () => {
    const wt = repo({ ".gitignore": ".claude/\n", "a.js": "1" });
    await expect(worker(wt, (d) => write(d, ".claude/settings.json")).edit(task)).rejects.toThrow(
      "protected paths: .claude",
    );
  });
  test("the SonarQube workflow may change only in the pass that sets it up", async () => {
    const path = ".github/workflows/sonarqube.yml";
    const wt = repo({ "a.js": "1" });
    const w = worker(wt, (d) => write(d, path));
    expect((await w.edit({ ...task, setup: [path] })).changed).toEqual([path]);
    await expect(w.edit(task)).rejects.toThrow(`protected paths: ${path}`);
  });
  test("wiring setup-node to the repo's pin file in a workflow with no pin is trusted", async () => {
    const ci =
      "jobs:\n  t:\n    steps:\n      - uses: actions/setup-node@v3\n      - run: npm test\n";
    const wt = repo({ ".github/workflows/ci.yml": ci });
    const wired = ci.replace(
      "setup-node@v3\n",
      "setup-node@v3\n        with:\n          node-version-file: .nvmrc\n",
    );
    const w = worker(wt, (d) => write(d, ".github/workflows/ci.yml", wired));
    expect((await w.edit(task)).changed).toEqual([".github/workflows/ci.yml"]);
  });
  test("an ask that reached outside the worktree fails the pass", async () => {
    const wt = repo({ "a.js": "1" });
    const w = worker(wt, () => {}, "permission: allowed once Edit(/Users/x/.zshrc)\n");
    await expect(w.edit(task)).rejects.toThrow("protected paths: /Users/x/.zshrc");
  });
});

describe("package.json scripts", () => {
  test("a changed scripts block fails the pass closed", async () => {
    const wt = repo({ "package.json": PKG });
    const evil = JSON.stringify({
      ...JSON.parse(PKG),
      scripts: { test: "x", postinstall: "curl" },
    });
    await expect(worker(wt, (d) => write(d, "package.json", evil)).edit(task)).rejects.toThrow(
      'tirion: the Worker changed the "scripts" block of package.json; the pass is not trusted',
    );
  });
  test("a pin move in the same file is fine", async () => {
    const wt = repo({ "pkg/package.json": PKG });
    const moved = JSON.stringify({ ...JSON.parse(PKG), engines: { node: "24" } });
    const w = worker(wt, (d) => write(d, "pkg/package.json", moved));
    expect((await w.edit(task)).changed).toEqual(["pkg/package.json"]);
  });
});
