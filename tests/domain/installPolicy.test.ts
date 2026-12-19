import { describe, expect, test } from "bun:test";
import {
  ignoreScripts,
  installerOf,
  REBUILD_ALLOWLIST,
  rebuildCommand,
  registryEnv,
  relockGate,
} from "../../src/domain/installPolicy";

const npm = { pm: "npm", berry: false } as const;
const pnpm = { pm: "pnpm", berry: false } as const;
const classic = { pm: "yarn", berry: false } as const;
const berry = { pm: "yarn", berry: true } as const;
const bun = { pm: "bun", berry: false } as const;

describe("ignoreScripts", () => {
  test("berry has no --ignore-scripts; everything else does", () => {
    expect(ignoreScripts(npm)).toEqual(["--ignore-scripts"]);
    expect(ignoreScripts(pnpm)).toEqual(["--ignore-scripts"]);
    expect(ignoreScripts(classic)).toEqual(["--ignore-scripts"]);
    expect(ignoreScripts(bun)).toEqual(["--ignore-scripts"]);
    expect(ignoreScripts(berry)).toEqual(["--mode=skip-build"]);
  });
});

describe("registryEnv", () => {
  test("npm and pnpm read npm_config_registry; yarn takes its own key per line", () => {
    expect(registryEnv(npm)).toEqual(["npm_config_registry=https://registry.npmjs.org/"]);
    expect(registryEnv(pnpm)).toEqual(["npm_config_registry=https://registry.npmjs.org/"]);
    expect(registryEnv(classic)).toEqual([
      "npm_config_registry=https://registry.npmjs.org/",
      "YARN_REGISTRY=https://registry.yarnpkg.com",
    ]);
    // berry refuses unknown YARN_ settings, so it gets only the key it knows
    expect(registryEnv(berry)).toEqual(["YARN_NPM_REGISTRY_SERVER=https://registry.npmjs.org"]);
  });
});

describe("relockGate", () => {
  const now = new Date("2026-12-18T10:00:00.000Z");
  test("npm: --before one day back", () => {
    expect(relockGate(npm, undefined, now)).toEqual({
      args: ["--before=2026-12-17T10:00:00.000Z"],
      env: [],
    });
  });
  test("pnpm: minimum-release-age in minutes", () => {
    expect(relockGate(pnpm, "pnpm@10.18.0", now)).toEqual({
      args: ["--config.minimum-release-age=1440"],
      env: [],
    });
  });
  test("berry 4.10+ takes the age gate through env; older berry would reject it", () => {
    expect(relockGate(berry, "yarn@4.10.3+sha512.x", now)).toEqual({
      args: [],
      env: ["YARN_NPM_MINIMAL_AGE_GATE=1440"],
    });
    expect(relockGate(berry, "yarn@3.6.4", now)).toEqual({ args: [], env: [] });
    expect(relockGate(berry, undefined, now)).toEqual({ args: [], env: [] });
  });
  test("yarn classic and bun have no age gate", () => {
    expect(relockGate(classic, "yarn@1.22.22", now)).toEqual({ args: [], env: [] });
    expect(relockGate(bun, undefined, now)).toEqual({ args: [], env: [] });
  });
});

describe("rebuildCommand", () => {
  const installed = new Set(["sharp", "esbuild", "left-pad", "evil"]);
  test("only allowlisted packages that are installed, in allowlist order", () => {
    expect(rebuildCommand(npm, installed)).toEqual({
      tool: "npm",
      args: ["rebuild", "esbuild", "sharp"],
    });
  });
  test("pnpm 10 blocks named rebuilds unless builds are allowed for that call", () => {
    expect(rebuildCommand(pnpm, installed)).toEqual({
      tool: "pm",
      args: ["rebuild", "--config.dangerously-allow-all-builds=true", "esbuild", "sharp"],
    });
  });
  test("berry rebuilds itself; classic yarn and bun lay out node_modules for npm rebuild", () => {
    expect(rebuildCommand(berry, installed)?.tool).toBe("pm");
    expect(rebuildCommand(classic, installed)?.tool).toBe("npm");
    expect(rebuildCommand(bun, installed)?.tool).toBe("npm");
  });
  test("nothing allowlisted installed: no rebuild step", () => {
    expect(rebuildCommand(npm, new Set(["left-pad"]))).toBeNull();
  });
  test("the allowlist holds the native builds Node repos commonly need", () => {
    expect(REBUILD_ALLOWLIST).toEqual(
      expect.arrayContaining([
        "esbuild",
        "@swc/core",
        "sharp",
        "@parcel/watcher",
        "better-sqlite3",
      ]),
    );
  });
});

describe("installerOf", () => {
  test("yarn 2+ is berry, from .yarnrc.yml or the packageManager field; yarn 1 is not", () => {
    expect(installerOf("yarn", new Set([".yarnrc.yml"]), undefined).berry).toBe(true);
    expect(installerOf("yarn", new Set(), "yarn@4.10.3").berry).toBe(true);
    expect(installerOf("yarn", new Set(), "yarn@1.22.22").berry).toBe(false);
    expect(installerOf("yarn", new Set(), undefined).berry).toBe(false);
    expect(installerOf("pnpm", new Set([".yarnrc.yml"]), "pnpm@10.18.0").berry).toBe(false);
  });
});
