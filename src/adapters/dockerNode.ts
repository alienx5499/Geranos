const MAX_NAME = 63;

/** Install steps fetch on `bridge`; test steps run with no network. */
export interface StepEnv {
  network: "bridge" | "none";
  /** `KEY=value` lines for this step only */
  env: string[];
}
const OFFLINE: StepEnv = { network: "none", env: [] };

/** A repo's own scripts may call `pnpm` or `yarn` by name; the image has only corepack, so its shims go on PATH. */
const WITH_SHIMS = [
  "sh",
  "-c",
  'mkdir -p /tmp/bin && corepack enable --install-directory /tmp/bin && PATH="/tmp/bin:$PATH" exec "$@"',
  "sh",
];

/** How a Node major is provided and how a command runs on it. */
export interface NodeRunner {
  prepare(major: number): string[];
  argv(major: number, cmd: string[], dir: string, name: string, step?: StepEnv): string[];
  cleanup(name: string): string[];
  /** lists what a killed verify of `repo` may have left running, one id per line; empty when nothing can be */
  leftovers(repo: string): string[];
}

/**
 * Images pinned by digest, so a re-pushed tag cannot change what runs. Refresh:
 * `docker pull node:24 && docker image inspect node:24 --format '{{json .RepoDigests}}'`.
 */
export const NODE_IMAGES: Readonly<Record<number, string>> = {
  24: "node:24@sha256:2eff7bfe375e165896a9398f15ec98647a1882909c9fb31fca16dd3e1dfe3624",
};
const pinnedNode = (major: number) => NODE_IMAGES[major] ?? `node:${major}`;

/**
 * Runs commands in a throwaway read-only container: the worktree is the one writable mount (its
 * .git read-only, so test code cannot plant git config the host later runs), plus a cache beside
 * it that keeps corepack's package manager for the offline test step. No host env passes through.
 */
export const dockerNode = (image = pinnedNode): NodeRunner => ({
  prepare: (major) => ["docker", "pull", "-q", image(major)],
  argv: (major, cmd, dir, name, step = OFFLINE) => [
    "docker",
    "run",
    "--rm",
    "--name",
    name,
    // never root inside the container: the image's own unprivileged user
    "--user",
    "node",
    "--network",
    step.network,
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--pids-limit",
    "1024",
    "--memory",
    "4g",
    // test runners start one worker per core; uncapped, many cores run the 4 GB out of memory
    "--cpus",
    "4",
    "--read-only",
    "--tmpfs",
    "/tmp:exec",
    // npm and pnpm caches live in the node user's home
    "--tmpfs",
    "/home/node:exec,uid=1000,gid=1000",
    "-v",
    `${dir}:/w`,
    "-v",
    `${dir}/.git:/w/.git:ro`,
    "-v",
    `${dir}.geranos-cache:/cache`,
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
    ...step.env.flatMap((e) => ["-e", e]),
    image(major),
    ...(cmd[0] === "corepack" ? WITH_SHIMS : []),
    ...cmd,
  ],
  // Killing the docker CLI after a timeout leaves the container running.
  cleanup: (name) => ["docker", "rm", "-f", name],
  // the same holds for a kill -9 of Geranos: the restart must not install beside a container still at work
  leftovers: (repo) => {
    const now = Date.now();
    const anyTime = (step: string) =>
      `${containerName(repo, step, now).slice(0, -String(now).length)}[0-9]+`;
    return [
      "docker",
      "ps",
      "-aq",
      ...CONTAINER_STEPS.flatMap((step) => ["--filter", `name=^${anyTime(step)}$`]),
    ];
  },
});

/** Every step that runs in a container of its own. */
const CONTAINER_STEPS = ["install", "rebuild", "relock", "build", "test"];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9_.-]/g, "-");

/** A valid Docker container name; the repo part is cut first so step and n always survive. */
export const containerName = (repo: string, step: string, n: number): string => {
  const tail = slug(`-${step}-${n}`);
  return slug(`geranos-${repo}`).slice(0, MAX_NAME - tail.length) + tail;
};

/** Runs commands on the Node major fnm installs on the host. */
export const fnmNode = (fnm = "fnm"): NodeRunner => ({
  prepare: (major) => [fnm, "install", String(major)],
  argv: (major, cmd, _dir, _name, step = OFFLINE) => [
    fnm,
    "exec",
    `--using=${major}`,
    "--",
    ...(step.env.length ? ["env", ...step.env] : []),
    ...cmd,
  ],
  cleanup: () => [],
  leftovers: () => [],
});
