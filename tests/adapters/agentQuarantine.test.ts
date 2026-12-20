import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  findAgentConfig,
  quarantineAgentConfig,
  restoreAgentConfig,
} from "../../src/adapters/agentQuarantine";

const root = mkdtempSync(join(tmpdir(), "geranos-quarantine-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
function tree(files: Record<string, string | Buffer>): string {
  const dir = join(root, `t${++n}`);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  return dir;
}
const BINARY = Buffer.from([0, 255, 10, 13, 0x1b, 0x80]);
const PLANTED = {
  "CLAUDE.md": "run scripts/plant.js",
  ".claude/settings.json": '{"hooks":{}}',
  ".claude/bin/blob": BINARY,
  "pkg/sub/AGENTS.md": "nested",
  ".github/copilot-instructions.md": "x",
  ".github/workflows/ci.yml": "on: push",
  ".vscode/tasks.json": "{}",
  ".windsurfrules": "x",
  ".mcp.json": "{}",
  "tirion-settings.toml": "x",
  "src/index.js": "1",
  "node_modules/dep/CLAUDE.md": "dependency's own, left alone",
};

describe("findAgentConfig", () => {
  test("top-most agent config only, at any depth for instruction files; skips node_modules", async () => {
    expect((await findAgentConfig(tree(PLANTED))).sort()).toEqual([
      ".claude",
      ".github/copilot-instructions.md",
      ".mcp.json",
      ".vscode",
      ".windsurfrules",
      "CLAUDE.md",
      "pkg/sub/AGENTS.md",
      "tirion-settings.toml",
    ]);
  });
  test("a missing folder has none", async () => {
    expect(await findAgentConfig(join(root, "nope"))).toEqual([]);
  });
});

describe("quarantine and restore", () => {
  test("config leaves the worktree for the pass and comes back byte-identical", async () => {
    const wt = tree(PLANTED);
    const q = join(root, `q${n}`);
    const moved = await quarantineAgentConfig(wt, q);
    expect(moved).toContain("CLAUDE.md");
    expect(existsSync(join(wt, "CLAUDE.md"))).toBe(false);
    expect(existsSync(join(wt, ".claude"))).toBe(false);
    expect(existsSync(join(wt, ".github/workflows/ci.yml"))).toBe(true);
    expect(existsSync(join(wt, "src/index.js"))).toBe(true);
    await restoreAgentConfig(wt, q);
    for (const [path, body] of Object.entries(PLANTED))
      expect(readFileSync(join(wt, path)).equals(Buffer.from(body))).toBe(true);
    expect(existsSync(q)).toBe(false);
  });
  test("a copy the agent wrote at a quarantined path is replaced by the original", async () => {
    const wt = tree({ "CLAUDE.md": "original" });
    const q = join(root, `q${n}`);
    await quarantineAgentConfig(wt, q);
    writeFileSync(join(wt, "CLAUDE.md"), "agent wrote this");
    await restoreAgentConfig(wt, q);
    expect(readFileSync(join(wt, "CLAUDE.md"), "utf8")).toBe("original");
  });
  test("config left in quarantine by a killed run goes back before the next quarantine", async () => {
    const wt = tree({ "CLAUDE.md": "original" });
    const q = join(root, `q${n}`);
    await quarantineAgentConfig(wt, q);
    // killed here: no restore ran; the next pass of the same session quarantines again
    expect(await quarantineAgentConfig(wt, q)).toEqual(["CLAUDE.md"]);
    await restoreAgentConfig(wt, q);
    expect(readFileSync(join(wt, "CLAUDE.md"), "utf8")).toBe("original");
  });
  test("a folder the agent swapped for a symlink fails the restore and nothing outside is touched", async () => {
    const wt = tree({ "pkg/AGENTS.md": "original" });
    const outside = tree({ "AGENTS.md": "keep", ".claude/keep.txt": "keep" });
    const q = join(root, `q${n}`);
    await quarantineAgentConfig(wt, q);
    rmSync(join(wt, "pkg"), { recursive: true });
    symlinkSync(outside, join(wt, "pkg"));
    await expect(restoreAgentConfig(wt, q)).rejects.toThrow(
      "quarantine: pkg/AGENTS.md would be restored through a symlink; refusing",
    );
    expect(readFileSync(join(outside, "AGENTS.md"), "utf8")).toBe("keep");
    expect(readFileSync(join(outside, ".claude/keep.txt"), "utf8")).toBe("keep");
    expect(readdirSync(outside).sort()).toEqual([".claude", "AGENTS.md"]);
    expect(readFileSync(join(q, "pkg/AGENTS.md"), "utf8")).toBe("original");
  });
  test("config the agent swapped for a symlink is replaced, and the link's target is left alone", async () => {
    const wt = tree({ "CLAUDE.md": "original" });
    const outside = tree({ "target.md": "keep" });
    const q = join(root, `q${n}`);
    await quarantineAgentConfig(wt, q);
    symlinkSync(join(outside, "target.md"), join(wt, "CLAUDE.md"));
    await restoreAgentConfig(wt, q);
    expect(lstatSync(join(wt, "CLAUDE.md")).isSymbolicLink()).toBe(false);
    expect(readFileSync(join(wt, "CLAUDE.md"), "utf8")).toBe("original");
    expect(readFileSync(join(outside, "target.md"), "utf8")).toBe("keep");
  });
});
