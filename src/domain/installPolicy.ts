import type { PackageManager } from "./testRun";

/** Which installer runs: yarn 2+ ("berry") takes different flags and settings than yarn 1. */
export interface Installer {
  pm: PackageManager;
  berry: boolean;
}

/** The only dependencies whose install scripts run, through the rebuild step after a scripts-off install. */
export const REBUILD_ALLOWLIST = [
  "esbuild",
  "@swc/core",
  "sharp",
  "@parcel/watcher",
  "better-sqlite3",
] as const;

const NPM_REGISTRY = "https://registry.npmjs.org/";
const AGE_MINUTES = 24 * 60;

/** Install flag that keeps every dependency's lifecycle scripts from running. */
export const ignoreScripts = (i: Installer): string[] =>
  i.berry ? ["--mode=skip-build"] : ["--ignore-scripts"];

/**
 * Env that pins the registry; env beats a project .npmrc / .yarnrc / .yarnrc.yml (checked in
 * node:24 for npm 11, pnpm 10, yarn 1.22 and 4.10). Berry refuses unknown YARN_ keys, so it gets one.
 */
export function registryEnv(i: Installer): string[] {
  if (i.berry) return ["YARN_NPM_REGISTRY_SERVER=https://registry.npmjs.org"];
  const npm = [`npm_config_registry=${NPM_REGISTRY}`];
  return i.pm === "yarn" ? [...npm, "YARN_REGISTRY=https://registry.yarnpkg.com"] : npm;
}

/** Yarn 2+ ("berry") shows by its .yarnrc.yml or a `packageManager` of yarn@2 or later. */
export function installerOf(
  pm: PackageManager,
  names: ReadonlySet<string>,
  packageManager: string | undefined,
): Installer {
  const yarn = versionOf(packageManager, "yarn");
  return { pm, berry: pm === "yarn" && (yarn ? yarn[0] >= 2 : names.has(".yarnrc.yml")) };
}

/** [major, minor] from a `packageManager` field such as `yarn@4.10.3+sha512...`. */
function versionOf(field: string | undefined, tool: string): [number, number] | null {
  const m = field?.match(new RegExp(`^${tool}@(\\d+)\\.(\\d+)`));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * Relock accepts only versions at least a day old. pnpm older than 10.16 ignores the setting
 * silently; yarn 1 and bun have no such setting, so their relock is not age-gated.
 */
export function relockGate(
  i: Installer,
  packageManager: string | undefined,
  now: Date,
): { args: string[]; env: string[] } {
  if (i.pm === "npm")
    return {
      args: [`--before=${new Date(now.getTime() - AGE_MINUTES * 60_000).toISOString()}`],
      env: [],
    };
  if (i.pm === "pnpm") return { args: [`--config.minimum-release-age=${AGE_MINUTES}`], env: [] };
  const yarn = versionOf(packageManager, "yarn");
  const gated = i.berry && yarn !== null && (yarn[0] > 4 || (yarn[0] === 4 && yarn[1] >= 10));
  return { args: [], env: gated ? [`YARN_NPM_MINIMAL_AGE_GATE=${AGE_MINUTES}`] : [] };
}

/**
 * Rebuild of the allowlisted packages that are installed; null when none are. pnpm 10 skips a
 * named rebuild unless builds are allowed for that call. Yarn 1 and bun lay out node_modules
 * the way npm does, so npm rebuilds for them.
 */
export function rebuildCommand(
  i: Installer,
  installed: ReadonlySet<string>,
): { tool: "pm" | "npm"; args: string[] } | null {
  const names = REBUILD_ALLOWLIST.filter((n) => installed.has(n));
  if (!names.length) return null;
  if (i.pm === "pnpm")
    return {
      tool: "pm",
      args: ["rebuild", "--config.dangerously-allow-all-builds=true", ...names],
    };
  return { tool: i.berry ? "pm" : "npm", args: ["rebuild", ...names] };
}
