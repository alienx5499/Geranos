import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { byCodeUnit } from "../domain/text";
import type { RunProcess } from "./process";

/** The only parent variables the agent sees: no GitHub or SonarQube token reaches it. */
const AGENT_ENV_KEYS = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "LANG",
  "LC_ALL",
  "TERM",
];
/** Model provider settings and keys the agent needs to reach its model. */
const AGENT_ENV_PREFIXES = ["TIRION_", "OLLAMA_", "ANTHROPIC_", "GEMINI_", "GOOGLE_", "OPENAI_"];
/** These would let a repo's checked-in tirion-settings.toml start MCP servers or grant permissions. */
const UNTRUSTED_PREFIX = "TIRION_TRUST_";

export function agentEnv(
  parent: Record<string, string | undefined> = process.env,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(parent))
    if (
      v !== undefined &&
      !k.startsWith(UNTRUSTED_PREFIX) &&
      (AGENT_ENV_KEYS.includes(k) || AGENT_ENV_PREFIXES.some((p) => k.startsWith(p)))
    )
      env[k] = v;
  return env;
}

/**
 * Host git after an agent pass ignores repo hooks and fsmonitor; with the snapshot check below,
 * a hook or config line the agent wrote never runs on the host.
 */
export const SAFE_GIT = ["git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false"];

/** Longest a host git read may take. */
export const GIT_TIMEOUT_MS = 60_000;

/** Host git through SAFE_GIT; its stdout on a clean exit, null on any failure or timeout. */
export async function safeGit(
  run: RunProcess,
  cwd: string,
  args: string[],
): Promise<string | null> {
  const p = await run([...SAFE_GIT, ...args], { cwd, timeoutMs: GIT_TIMEOUT_MS });
  return p.end.kind === "exit" && p.end.code === 0 ? p.stdout : null;
}

/**
 * `[branch "x"]` keys only record upstreams and merge bases (Tirion's git tooling writes
 * `vscode-merge-base` there); none of them runs code, so they are left out of the snapshot.
 */
export function withoutBranchSections(config: string): string {
  let inBranch = false;
  return config
    .split("\n")
    .filter((line) => {
      const header = line.trim().match(/^\[\s*([^\s\]"]+)/);
      if (header) inBranch = header[1]?.toLowerCase() === "branch";
      return !inBranch && line.trim() !== "";
    })
    .join("\n");
}

/** Hash of `.git/config` and every file under `.git/hooks`; changes if the agent touched either. */
export async function gitControlSnapshot(worktree: string): Promise<string> {
  const h = createHash("sha256");
  h.update(
    withoutBranchSections(await readFile(join(worktree, ".git", "config"), "utf8").catch(() => "")),
  );
  const hooks = join(worktree, ".git", "hooks");
  const names = (await readdir(hooks).catch(() => [] as string[])).sort(byCodeUnit);
  const bodies = await Promise.all(
    names.map((n) => readFile(join(hooks, n)).catch(() => Buffer.alloc(0))),
  );
  names.forEach((n, i) => {
    h.update(`\0${n}\0`);
    h.update(bodies[i] ?? Buffer.alloc(0));
  });
  return h.digest("hex");
}
