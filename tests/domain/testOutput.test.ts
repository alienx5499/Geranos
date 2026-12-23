import { describe, expect, test } from "bun:test";
import { errorLines, failingTests, staleLockfile, tailLines } from "../../src/domain/testOutput";

// Output shapes written from each runner's default reporter; names are made up.
const VITEST = `
 RUN  v3.2.4 /repo

 ❯ src/api/user.test.ts (3 tests | 1 failed) 12ms
   ✓ User API > lists users 5ms
   × User API > returns 404 for a missing user 4ms
     → expected 200 to be 404

⎯⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/broken.test.ts [ src/broken.test.ts ]
Error: Cannot find module './gone'

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/api/user.test.ts > User API > returns 404 for a missing user
AssertionError: expected 200 to be 404
`;

const JEST = `
FAIL src/sum.test.js
  sum
    ✓ adds (2 ms)
    ✕ subtracts (3 ms)

  ● Console

    console.log
      hello

  ● sum › subtracts

    expect(received).toBe(expected)

FAIL src/boot.test.js
  ● Test suite failed to run

    Cannot find module 'gone'
`;

const MOCHA = `
  Array
    #indexOf()
      ✓ should return -1 when not present
      1) should return the index
      2) "before each" hook for "slices"


  1 passing (5ms)
  2 failing

  1) Array
       #indexOf()
         should return the index:
     AssertionError
`;

const NODE_SPEC = `
▶ math
  ✔ adds (0.5ms)
  ✖ subtracts (1.2ms)
    AssertionError [ERR_ASSERTION]: 1 !== 2
✖ math (2.1ms)
ℹ tests 2
ℹ fail 1

✖ failing tests:

test at test/math.test.js:5:3
✖ subtracts (1.2ms)
`;

const NODE_TAP = `
TAP version 13
# Subtest: adds
ok 1 - adds
# Subtest: subtracts
not ok 2 - subtracts
not ok 3 - later # TODO
not ok 4 - flaky # SKIP not on ci
1..4
`;

const AVA = `
  ✔ adds
  ✘ [fail]: subtracts
  ─
  1 test failed
`;

describe("failingTests", () => {
  test("vitest: failed tests and failed suites from the summary", () =>
    expect(failingTests(VITEST)).toEqual([
      "src/broken.test.ts",
      "src/api/user.test.ts > User API > returns 404 for a missing user",
    ]));
  test("jest: failing files and test titles, not console or suite headers", () =>
    expect(failingTests(JEST)).toEqual(["src/sum.test.js", "sum › subtracts", "src/boot.test.js"]));
  test("mocha: numbered titles before the failing summary", () =>
    expect(failingTests(MOCHA)).toEqual([
      "should return the index",
      '"before each" hook for "slices"',
    ]));
  test("numbered lines without a mocha summary are not guessed at", () =>
    expect(failingTests("Steps:\n  1) install\n  2) run\n")).toEqual([]));
  test("node --test spec reporter: once per name, durations cut", () =>
    expect(failingTests(NODE_SPEC)).toEqual(["subtracts", "math"]));
  test("node --test TAP: not ok lines, TODO and SKIP left out", () =>
    expect(failingTests(NODE_TAP)).toEqual(["subtracts"]));
  test("ava", () => expect(failingTests(AVA)).toEqual(["subtracts"]));
  test("colour codes are stripped first", () =>
    expect(failingTests("\u001b[31m✖ subtracts\u001b[39m \u001b[90m(1ms)\u001b[39m")).toEqual([
      "subtracts",
    ]));
  test("unknown output gives no names", () =>
    expect(failingTests("Error: something broke\nexit 1")).toEqual([]));
});

describe("tailLines", () => {
  test("keeps the last n lines and drops the trailing newline", () =>
    expect(tailLines("a\nb\nc\nd\n", 2)).toBe("c\nd"));
  test("short text comes back whole", () => expect(tailLines("a\r\nb", 5)).toBe("a\nb"));
  test("empty", () => expect(tailLines("", 3)).toBe(""));
});

describe("staleLockfile", () => {
  test("pnpm, npm ci and yarn refusals", () => {
    expect(staleLockfile(" ERR_PNPM_OUTDATED_LOCKFILE  Cannot install")).toBe(true);
    expect(
      staleLockfile(
        "➤ YN0028: │ The lockfile would have been modified by this install, which is explicitly forbidden.",
      ),
    ).toBe(true);
    expect(
      staleLockfile(
        "`npm ci` can only install packages when your package.json and package-lock.json are in sync",
      ),
    ).toBe(true);
    expect(
      staleLockfile(
        "error Your lockfile needs to be updated, but yarn was run with `--frozen-lockfile`.",
      ),
    ).toBe(true);
    expect(staleLockfile("ERR_PNPM_FETCH_404")).toBe(false);
  });
});

describe("errorLines", () => {
  test("keeps gyp and pnpm errors, drops deprecation warnings", () => {
    const out =
      "(node:1) [DEP0169] DeprecationWarning: url.parse() is prone to errors\ngyp ERR! node -v v24\n ERR_PNPM_FETCH_404 x\nok";
    expect(errorLines(out)).toEqual(["gyp ERR! node -v v24", "ERR_PNPM_FETCH_404 x"]);
  });
});

describe("failingTests with a linter in the test script", () => {
  const XO = `
  source/predicates/string.ts:104:10
  ✖  104:10  This assertion is unnecessary.  @typescript-eslint/no-unnecessary-type-assertion

  source/utils/match-shape.ts:73:23
  ✖   73:23  This assertion is unnecessary.  @typescript-eslint/no-unnecessary-type-assertion
  ✖  126:23  This assertion is unnecessary.  @typescript-eslint/no-unnecessary-type-assertion

  3 errors
`;
  test("names the file of every lint error", () => {
    const rule = "This assertion is unnecessary.  @typescript-eslint/no-unnecessary-type-assertion";
    expect(failingTests(XO)).toEqual([
      `source/predicates/string.ts:104:10  ${rule}`,
      `source/utils/match-shape.ts:73:23  ${rule}`,
      `source/utils/match-shape.ts:126:23  ${rule}`,
    ]);
  });
  test("leaves a lint error alone when no file was printed before it", () => {
    expect(failingTests("✖  104:10  Unexpected any")).toEqual(["104:10  Unexpected any"]);
  });
});

test("pnpm's longer name for a stale lockfile counts too", () =>
  expect(staleLockfile("Error: ERR_PNPM_FROZEN_LOCKFILE_WITH_OUTDATED_LOCKFILE")).toBe(true));
