import type { RunProcess } from "./process";

const BASE_BRANCH = "main";

/** The clone's default branch (`origin/HEAD`), so a `master` repo gets its PR on `master`. */
export async function baseBranch(run: RunProcess, root: string): Promise<string> {
  const p = await run(["git", "symbolic-ref", "--short", "refs/remotes/origin/HEAD"], {
    cwd: root,
    timeoutMs: 10_000,
  });
  const ref = p.end.kind === "exit" && p.end.code === 0 ? p.stdout.trim() : "";
  return ref.replace(/^origin\//, "") || BASE_BRANCH;
}
