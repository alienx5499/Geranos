// Growth benchmark for repo listing with n files under node_modules. Usage: bun bench/listFiles.ts <n>
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fsRepoFiles } from "../src/adapters/fsRepoFiles";

const n = Number(process.argv[2] ?? 1000);
const root = mkdtempSync(join(tmpdir(), "geranos-bench-"));
try {
  for (let i = 0; i < 20; i++) writeFileSync(join(root, `src${i}.ts`), "");
  for (let p = 0; p < Math.ceil(n / 50); p++) {
    const dir = join(root, "node_modules", `pkg${p}`, "lib");
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < 50 && p * 50 + i < n; i++) writeFileSync(join(dir, `f${i}.js`), "");
  }
  const started = performance.now();
  const paths = await fsRepoFiles(root).list();
  console.log(JSON.stringify({ n, files: paths.length, ms: performance.now() - started }));
} finally {
  rmSync(root, { recursive: true, force: true });
}
