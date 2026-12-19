import { describe, expect, test } from "bun:test";
import {
  addedPackages,
  foreignHosts,
  lockPackages,
  scriptsChanged,
} from "../../src/domain/supplyChain";

const NPM_V3 = JSON.stringify(
  {
    lockfileVersion: 3,
    packages: {
      "": { name: "root" },
      "node_modules/is-number": {
        version: "7.0.0",
        resolved: "https://registry.npmjs.org/is-number/-/is-number-7.0.0.tgz",
      },
      "node_modules/@babel/core": {
        version: "7.24.0",
        resolved: "https://registry.npmjs.org/@babel/core/-/core-7.24.0.tgz",
      },
      "node_modules/a/node_modules/@s/b": { version: "1.0.0" },
      "node_modules/local": { resolved: "file:../local", link: true },
    },
  },
  null,
  2,
);
const NPM_V1 = JSON.stringify(
  {
    lockfileVersion: 1,
    dependencies: {
      left: {
        version: "1.0.0",
        resolved: "https://evil.example.com/left-1.0.0.tgz",
        dependencies: { inner: { version: "2.0.0" } },
      },
    },
  },
  null,
  2,
);
const PNPM_V9 = `lockfileVersion: '9.0'

importers:
  .:
    dependencies:
      esbuild:
        specifier: 0.25.0

packages:

  '@babel/core@7.24.0':
    resolution: {integrity: sha512-abc}

  esbuild@0.25.0:
    resolution: {integrity: sha512-def}

  evil@1.0.0:
    resolution: {tarball: https://evil.example.com/evil-1.0.0.tgz}

snapshots:

  vite@5.0.0(esbuild@0.25.0):
    dependencies:
      esbuild: 0.25.0
`;
const PNPM_V5 = `lockfileVersion: 5.4

packages:

  /@babel/core/7.24.0:
    resolution: {integrity: sha512-abc}

  /vite/5.0.0_esbuild@0.25.0:
    resolution: {integrity: sha512-def}
`;
const YARN_CLASSIC = `# yarn lockfile v1


"@babel/core@^7.0.0", "@babel/core@^7.1.0":
  version "7.24.0"
  resolved "https://registry.yarnpkg.com/@babel/core/-/core-7.24.0.tgz#abc"

is-number@^7.0.0:
  version "7.0.0"
  resolved "https://registry.npmjs.org/is-number/-/is-number-7.0.0.tgz#def"
`;
const YARN_BERRY = `__metadata:
  version: 8

"is-number@npm:7.0.0":
  version: 7.0.0
  resolution: "is-number@npm:7.0.0"

"left@https://git.evil.example.com/left.tgz":
  version: 1.0.0
  resolution: "left@https://git.evil.example.com/left.tgz"
`;

describe("lockPackages", () => {
  test("npm v3 packages map: nested and scoped names, links included", () => {
    expect([...lockPackages("package-lock.json", NPM_V3)].sort()).toEqual([
      "@babel/core",
      "@s/b",
      "is-number",
      "local",
    ]);
  });
  test("npm v1 dependencies tree, nested too", () => {
    expect([...lockPackages("package-lock.json", NPM_V1)].sort()).toEqual(["inner", "left"]);
  });
  test("pnpm v9 packages and snapshots, peer suffix dropped", () => {
    expect([...lockPackages("pnpm-lock.yaml", PNPM_V9)].sort()).toEqual([
      "@babel/core",
      "esbuild",
      "evil",
      "vite",
    ]);
  });
  test("pnpm v5 slash keys", () => {
    expect([...lockPackages("pnpm-lock.yaml", PNPM_V5)].sort()).toEqual(["@babel/core", "vite"]);
  });
  test("yarn classic and berry headers", () => {
    expect([...lockPackages("yarn.lock", YARN_CLASSIC)].sort()).toEqual([
      "@babel/core",
      "is-number",
    ]);
    expect([...lockPackages("yarn.lock", YARN_BERRY)].sort()).toEqual(["is-number", "left"]);
  });
  test("an unparseable npm lockfile has no names rather than throwing", () => {
    expect(lockPackages("package-lock.json", "{").size).toBe(0);
  });
});

describe("foreignHosts", () => {
  test("only the npm and yarn registries are allowed", () => {
    expect(foreignHosts(NPM_V3)).toEqual([]);
    expect(foreignHosts(YARN_CLASSIC)).toEqual([]);
    expect(foreignHosts(NPM_V1)).toEqual(["evil.example.com"]);
    expect(foreignHosts(PNPM_V9)).toEqual(["evil.example.com"]);
    expect(foreignHosts(YARN_BERRY)).toEqual(["git.evil.example.com"]);
  });
  test("git, ssh and scoped registry lines in rc files count", () => {
    expect(
      foreignHosts(
        "registry=https://registry.npmjs.org/\n@acme:registry=https://npm.acme.dev/\n" +
          '"resolved": "git+ssh://git@github.com/o/r.git#abc"',
      ),
    ).toEqual(["npm.acme.dev", "github.com"]);
  });
  test("yarnrc.yml registry key counts; unrelated URLs do not", () => {
    expect(
      foreignHosts(
        'npmRegistryServer: "http://127.0.0.1:9"\nhomepage: https://example.com\n# see https://x.dev',
      ),
    ).toEqual(["127.0.0.1"]);
  });
});

describe("addedPackages", () => {
  test("names in the new lockfile that the old one lacked, sorted", () => {
    const old = YARN_CLASSIC;
    const now = `${YARN_CLASSIC}\nzod@^3.0.0:\n  version "3.0.0"\n\nleft-pad@^1.0.0:\n  version "1.0.0"\n`;
    expect(addedPackages("yarn.lock", old, now)).toEqual(["left-pad", "zod"]);
  });
  test("no old lockfile: nothing is flagged as new", () => {
    expect(addedPackages("yarn.lock", "", YARN_CLASSIC)).toEqual([]);
  });
});

describe("scriptsChanged", () => {
  const pkg = (scripts: unknown, extra = {}) => JSON.stringify({ name: "p", ...extra, scripts });
  test("engines or dependency moves leave scripts alone", () => {
    expect(
      scriptsChanged(pkg({ test: "jest" }), pkg({ test: "jest" }, { engines: { node: ">=24" } })),
    ).toBe(false);
  });
  test("an added, changed or removed script is a change", () => {
    expect(scriptsChanged(pkg({ test: "jest" }), pkg({ test: "jest", postinstall: "x" }))).toBe(
      true,
    );
    expect(scriptsChanged(pkg({ test: "jest" }), pkg({ test: "jest --ci" }))).toBe(true);
    expect(scriptsChanged(pkg({ test: "jest" }), pkg(undefined))).toBe(true);
  });
  test("key order alone is not a change", () => {
    expect(scriptsChanged(pkg({ a: "1", b: "2" }), pkg({ b: "2", a: "1" }))).toBe(false);
  });
  test("a new package.json with scripts counts; unparseable after the pass fails closed", () => {
    expect(scriptsChanged("", pkg({ postinstall: "x" }))).toBe(true);
    expect(scriptsChanged("", pkg(undefined))).toBe(false);
    expect(scriptsChanged(pkg({ test: "jest" }), "{")).toBe(true);
  });
});
