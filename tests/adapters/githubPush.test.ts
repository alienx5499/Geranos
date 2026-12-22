import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { githubHost, liveExec } from "../../src/adapters/github";

const dir = mkdtempSync(join(tmpdir(), "geranos-push-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("a push run again after a lost one still works when the edit deleted a file", async () => {
  const git = liveExec();
  const run = (...args: string[]) => git(["git", ...args], dir);
  await run("init", "-q");
  await run("config", "user.email", "night@example.com");
  await run("config", "user.name", "night");
  await run("config", "commit.gpgsign", "false");
  writeFileSync(join(dir, ".nvmrc"), "20\n");
  await run("add", ".nvmrc");
  await run("commit", "-qm", "base");
  rmSync(join(dir, ".nvmrc"));
  writeFileSync(join(dir, ".node-version"), "24\n");

  let down = true;
  const host = githubHost({
    forkOwner: "night",
    worktreeFor: () => dir,
    dryRun: false,
    // git runs for real; only the network push is stubbed, and it fails the first time
    exec: async (argv, cwd) => {
      if (!argv.includes("push")) return git(argv, cwd);
      if (down) {
        down = false;
        throw new Error("github: push failed");
      }
      return "";
    },
  });
  const change = {
    repo: "acme/api",
    fork: "night/api",
    branch: "geranos/node-24",
    message: "chore: move to node 24",
    files: [".nvmrc", ".node-version"],
  };

  await expect(host.push(change)).rejects.toThrow("push failed");
  expect((await host.push(change)).sha).toMatch(/^[0-9a-f]{40}$/);
  expect(await run("ls-tree", "--name-only", "HEAD")).toBe(".node-version\n");
});
