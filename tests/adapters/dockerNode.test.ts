import { describe, expect, test } from "bun:test";
import { containerName, dockerNode, fnmNode, NODE_IMAGES } from "../../src/adapters/dockerNode";

const cmd = ["npm", "ci"];
const argv = (runner = dockerNode()) => runner.argv(16, cmd, "/tmp/x", "geranos-a");

describe("dockerNode", () => {
  test("argv is the exact hardened docker run; the default step has no network", () => {
    expect(argv()).toEqual([
      "docker",
      "run",
      "--rm",
      "--name",
      "geranos-a",
      "--user",
      "node",
      "--network",
      "none",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges",
      "--pids-limit",
      "1024",
      "--memory",
      "4g",
      "--cpus",
      "4",
      "--read-only",
      "--tmpfs",
      "/tmp:exec",
      "--tmpfs",
      "/home/node:exec,uid=1000,gid=1000",
      "-v",
      "/tmp/x:/w",
      "-v",
      "/tmp/x/.git:/w/.git:ro",
      "-v",
      "/tmp/x.geranos-cache:/cache",
      "-w",
      "/w",
      "-e",
      "CI=1",
      "-e",
      "NO_COLOR=1",
      "-e",
      "FORCE_COLOR=0",
      "-e",
      "COREPACK_ENABLE_DOWNLOAD_PROMPT=0",
      "-e",
      "COREPACK_HOME=/cache/corepack",
      "node:16",
      "npm",
      "ci",
    ]);
  });
  test("install steps ask for the bridge network and add their env; nothing privileged or on the host", () => {
    const a = dockerNode().argv(16, cmd, "/tmp/x", "geranos-a", {
      network: "bridge",
      env: ["npm_config_registry=https://registry.npmjs.org/"],
    });
    expect(a[a.indexOf("--network") + 1]).toBe("bridge");
    const env = a.flatMap((x, i) => (x === "-e" ? [a[i + 1]] : []));
    expect(env.at(-1)).toBe("npm_config_registry=https://registry.npmjs.org/");
    // install scripts are off, so no build-allowing env reaches any step
    expect(env.some((e) => e?.includes("dangerously_allow_all_builds"))).toBe(false);
    expect(a).not.toContain("--privileged");
    expect(a[a.indexOf("--user") + 1]).toBe("node");
  });
  test("the worktree is the only writable mount besides the per-worktree cache; .git is read-only", () => {
    const mounts = argv().flatMap((x, i, a) => (x === "-v" ? [a[i + 1]] : []));
    expect(mounts).toEqual(["/tmp/x:/w", "/tmp/x/.git:/w/.git:ro", "/tmp/x.geranos-cache:/cache"]);
  });
  test("Node 24 runs the digest-pinned image; other majors and overrides by tag", () => {
    expect(NODE_IMAGES[24]).toMatch(/^node:24@sha256:[0-9a-f]{64}$/);
    expect(dockerNode().prepare(24)).toEqual(["docker", "pull", "-q", NODE_IMAGES[24] ?? ""]);
    expect(dockerNode().argv(24, cmd, "/tmp/x", "n")).toContain(NODE_IMAGES[24] ?? "");
    expect(dockerNode().prepare(18)).toEqual(["docker", "pull", "-q", "node:18"]);
    const runner = dockerNode((major) => `registry.local/node:${major}-slim`);
    expect(runner.prepare(20)).toEqual(["docker", "pull", "-q", "registry.local/node:20-slim"]);
    expect(runner.argv(20, cmd, "/tmp/x", "geranos-a")).toContain("registry.local/node:20-slim");
  });
  test("cleanup force-removes the container", () => {
    expect(dockerNode().cleanup("geranos-a")).toEqual(["docker", "rm", "-f", "geranos-a"]);
  });
});

describe("corepack tools", () => {
  test("a script that calls pnpm itself finds it: the shims go on PATH inside the container", () => {
    const a = dockerNode().argv(24, ["corepack", "pnpm", "run", "build"], "/tmp/x", "geranos-a");
    expect(a.slice(-8, -5)).toEqual([
      "sh",
      "-c",
      'mkdir -p /tmp/bin && corepack enable --install-directory /tmp/bin && PATH="/tmp/bin:$PATH" exec "$@"',
    ]);
    expect(a.slice(-5)).toEqual(["sh", "corepack", "pnpm", "run", "build"]);
  });
});

describe("leftovers", () => {
  const filters = (repo: string) =>
    dockerNode()
      .leftovers(repo)
      .filter((a) => a.startsWith("name="));
  const finds = (repo: string, name: string) =>
    filters(repo).some((f) => new RegExp(f.slice("name=".length)).test(name));
  test("finds this repo's containers from any earlier run, and no other repo's", () => {
    for (const step of ["install", "rebuild", "relock", "build", "test"])
      expect(finds("o/r", containerName("o/r", step, 1766490000000))).toBe(true);
    expect(finds("o/r", containerName("o/r-2", "test", 1766490000000))).toBe(false);
    expect(finds("o/r", "someone-elses-db")).toBe(false);
  });
});

describe("containerName", () => {
  test("lowercase, allowed characters only, geranos- prefix", () => {
    const name = containerName("Org/Repo.Name", "install", 2);
    expect(name).toBe("geranos-org-repo.name-install-2");
    expect(name).toMatch(/^geranos-[a-z0-9_.-]+$/);
  });
  test("odd characters become dashes", () => {
    expect(containerName("o/r@v1 x", "test", 1)).toMatch(/^[a-z0-9_.-]+$/);
  });
  test("a 200-char repo name stays within 63 chars and keeps step and n", () => {
    const name = containerName(`o/${"R".repeat(200)}`, "install", 12);
    expect(name.length).toBeLessThanOrEqual(63);
    expect(name.startsWith("geranos-")).toBe(true);
    expect(name.endsWith("-install-12")).toBe(true);
  });
});

describe("fnmNode", () => {
  test("argv matches the fnm prefix and ignores dir and name", () => {
    const runner = fnmNode();
    const expected = ["fnm", "exec", "--using=16", "--", "npm", "ci"];
    expect(runner.argv(16, cmd, "/tmp/x", "geranos-a")).toEqual(expected);
    expect(runner.argv(16, cmd, "/elsewhere", "other")).toEqual(expected);
  });
  test("step env reaches the command; network is not fnm's to change", () => {
    const a = fnmNode().argv(16, cmd, "/tmp/x", "n", { network: "bridge", env: ["A=1"] });
    expect(a).toEqual(["fnm", "exec", "--using=16", "--", "env", "A=1", "npm", "ci"]);
  });
  test("prepare installs the major, cleanup does nothing, binary is configurable", () => {
    expect(fnmNode().prepare(24)).toEqual(["fnm", "install", "24"]);
    expect(fnmNode("/opt/fnm").prepare(24)).toEqual(["/opt/fnm", "install", "24"]);
    expect(fnmNode().cleanup("geranos-a")).toEqual([]);
  });
});
