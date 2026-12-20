import { beforeFirst, byCodeUnit } from "./text";

export type Lockfile = "package-lock.json" | "npm-shrinkwrap.json" | "pnpm-lock.yaml" | "yarn.lock";

const PARSED: ReadonlySet<string> = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "yarn.lock",
]);
export const isParsedLockfile = (file: string): file is Lockfile => PARSED.has(file);

export const ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  "registry.npmjs.org",
  "registry.yarnpkg.com",
]);

/** `@scope/name@range` or `name@range`: the name ends at the first `@` after position 0. */
const nameOf = (spec: string) => {
  const at = spec.indexOf("@", 1);
  return at > 0 ? spec.slice(0, at) : spec;
};

type NpmDeps = Record<string, { dependencies?: NpmDeps }>;
function npmNames(text: string): Set<string> {
  const names = new Set<string>();
  let lock: { packages?: Record<string, unknown>; dependencies?: NpmDeps };
  try {
    lock = JSON.parse(text);
  } catch {
    return names;
  }
  for (const key of Object.keys(lock.packages ?? {})) {
    const at = key.lastIndexOf("node_modules/");
    if (at >= 0) names.add(key.slice(at + "node_modules/".length));
  }
  // lockfile v1 has only the nested dependencies tree
  const walk = (deps: NpmDeps = {}) => {
    for (const [name, d] of Object.entries(deps)) {
      names.add(name);
      walk(d.dependencies);
    }
  };
  if (!lock.packages) walk(lock.dependencies);
  return names;
}

function pnpmNames(text: string): Set<string> {
  const names = new Set<string>();
  const v5 = /^lockfileVersion: '?5/m.test(text);
  let section = "";
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) section = line;
    const key = line.match(/^ {2}'?([^\s':][^']*?)'?:\s*$/)?.[1];
    if (!key || (section !== "packages:" && section !== "snapshots:")) continue;
    const spec = beforeFirst(key.replace(/^\//, ""), "(");
    if (!v5) names.add(nameOf(spec));
    // v5 keys are /name/version or /@scope/name/version, peers after `_`
    else names.add(spec.split("/").slice(0, -1).join("/"));
  }
  return names;
}

function yarnNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const line of text.split("\n")) {
    if (!/^[^\s#].*:$/.test(line) || line.startsWith("__metadata")) continue;
    names.add(nameOf((line.split(",")[0] ?? "").replace(/:$/, "").replace(/"/g, "").trim()));
  }
  return names;
}

/** Package names a lockfile installs; an unreadable one gives none. */
export function lockPackages(file: Lockfile, text: string): Set<string> {
  if (file === "pnpm-lock.yaml") return pnpmNames(text);
  if (file === "yarn.lock") return yarnNames(text);
  return npmNames(text);
}

/** Names the new lockfile has and the old one did not; no old lockfile means nothing to compare. */
export function addedPackages(file: Lockfile, oldText: string, newText: string): string[] {
  if (!oldText.trim()) return [];
  const old = lockPackages(file, oldText);
  return [...lockPackages(file, newText)].filter((n) => !old.has(n)).sort(byCodeUnit);
}

// Lines that say where a package comes from, in lockfiles and in .npmrc / .yarnrc / .yarnrc.yml.
const SOURCE_LINE = /resolved|tarball|resolution|repo:|registry/i;
const URL_HOST = /\b(?:https?|git\+https?|git\+ssh|ssh|git):\/\/(?:[^@/\s"']+@)?([^/:\s"'#]+)/g;

/** Hosts other than the npm and yarn registries that a lockfile or rc file fetches from. */
export function foreignHosts(text: string): string[] {
  const hosts = new Set<string>();
  for (const line of text.split("\n")) {
    if (line.trimStart().startsWith("#") || !SOURCE_LINE.test(line)) continue;
    for (const m of line.matchAll(URL_HOST)) {
      const host = (m[1] ?? "").toLowerCase();
      if (!ALLOWED_HOSTS.has(host)) hosts.add(host);
    }
  }
  return [...hosts];
}

function scriptsOf(pkgJson: string): string | null {
  const scripts = (JSON.parse(pkgJson) as { scripts?: Record<string, string> }).scripts ?? {};
  return JSON.stringify(Object.entries(scripts).sort(([a], [b]) => a.localeCompare(b)));
}

/** Did the "scripts" block change? An empty `before` is a new file; an unparseable `after` counts as changed. */
export function scriptsChanged(before: string, after: string): boolean {
  try {
    return (before.trim() ? scriptsOf(before) : "[]") !== scriptsOf(after);
  } catch {
    return true;
  }
}
