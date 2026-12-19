import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunProcess } from "../../src/adapters/process";
import { buildModel, tirionWorker } from "../../src/adapters/tirion";
import { fixture } from "../support/cycles";
import { task } from "../support/tirionTask";

const dir = mkdtempSync(join(tmpdir(), "geranos-model-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("build model", () => {
  test("Claude Sonnet through Tirion's claude_code profile unless Geranos config says otherwise", () => {
    expect(buildModel({})).toEqual({ profile: "claude_code", model: "claude-sonnet-5-5" });
    expect(buildModel({ GERANOS_BUILD_PROFILE: "ollama", GERANOS_BUILD_MODEL: "qwen3.8" })).toEqual(
      { profile: "ollama", model: "qwen3.8" },
    );
  });

  test("the agent's env carries the build model over the parent's and still drops trust switches", async () => {
    let seen: Record<string, string> = {};
    const run: RunProcess = async (argv, opts) => {
      if (argv[0] !== "git") {
        seen = opts.cleanEnv ?? {};
        return {
          end: { kind: "exit", code: 0 },
          ms: 1,
          stdout: fixture("tirion/result.constructed.json"),
          stderr: "",
        };
      }
      const out = argv.includes("rev-parse") ? "abc\n" : "";
      return { end: { kind: "exit", code: 0 }, ms: 1, stdout: out, stderr: "" };
    };
    // a parent model setting (the old qwen .env) must not win over Geranos config
    const before = process.env.TIRION_BUILD_BASE_MODEL;
    process.env.TIRION_BUILD_BASE_MODEL = "qwen3.8";
    process.env.TIRION_TRUST_WORKSPACE_MCP = "1";
    try {
      await tirionWorker(() => "/wt", {
        run,
        resultDir: join(dir, "r"),
        build: buildModel({}),
      }).edit(task);
    } finally {
      if (before === undefined) delete process.env.TIRION_BUILD_BASE_MODEL;
      else process.env.TIRION_BUILD_BASE_MODEL = before;
      delete process.env.TIRION_TRUST_WORKSPACE_MCP;
    }
    expect(seen.TIRION_BUILD_PROVIDER_PROFILE).toBe("claude_code");
    expect(seen.TIRION_BUILD_BASE_MODEL).toBe("claude-sonnet-5-5");
    expect(Object.keys(seen).some((k) => k.startsWith("TIRION_TRUST_"))).toBe(false);
  });
});
