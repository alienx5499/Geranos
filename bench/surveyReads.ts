// Survey time on a repo whose workflows are read both for pins and for a sonar scan.
// Usage: bun bench/surveyReads.ts <workflows>
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fsRepoFiles } from "../src/adapters/fsRepoFiles";
import { survey } from "../src/application/survey";
import { cycles } from "../tests/support/cycles";

const n = Number(process.argv[2] ?? 12);
const root = mkdtempSync(join(tmpdir(), "geranos-bench-"));
mkdirSync(join(root, ".github/workflows"), { recursive: true });
for (let i = 0; i < n; i++)
  writeFileSync(
    join(root, `.github/workflows/w${i}.yml`),
    "jobs:\n  t:\n    steps:\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 20\n",
  );
writeFileSync(join(root, "Dockerfile"), "FROM node:20\n");
const files = fsRepoFiles(root);
let reads = 0;
const counted = {
  list: () => files.list(),
  read: (p: string) => {
    reads++;
    return files.read(p);
  },
};
const deps = { files: counted, cycles: { fetch: async () => cycles } };
const day = new Date("2026-12-18");
for (let i = 0; i < 50; i++) await survey(deps, "a/b", day);
reads = 0;
const runs = 500;
const t = performance.now();
for (let i = 0; i < runs; i++) await survey(deps, "a/b", day);
console.log(`${((performance.now() - t) / runs).toFixed(3)} ms per survey, ${reads / runs} reads`);
rmSync(root, { recursive: true, force: true });
