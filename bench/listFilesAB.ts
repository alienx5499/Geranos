// A/B of the old Bun.Glob listing against fsRepoFiles. Usage: bun bench/listFilesAB.ts <srcFiles> <nodeModulesFiles> <old|new>
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fsRepoFiles } from "../src/adapters/fsRepoFiles";

const SKIPPED = new Set(["node_modules", ".git"]);
async function globList(root: string): Promise<string[]> {
  const paths: string[] = [];
  for await (const p of new Bun.Glob("**/*").scan({ cwd: root, dot: true, onlyFiles: true })) {
    if (!p.split("/").some((s) => SKIPPED.has(s))) paths.push(p);
  }
  return paths;
}

const [srcCount, nmCount, which] = [
  Number(process.argv[2]),
  Number(process.argv[3]),
  process.argv[4],
];
const root = mkdtempSync(join(tmpdir(), "geranos-bench-"));
const fill = (base: string, count: number) => {
  for (let p = 0; p < Math.ceil(count / 50); p++) {
    const dir = join(root, base, `d${p}`);
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < 50 && p * 50 + i < count; i++) writeFileSync(join(dir, `f${i}.ts`), "");
  }
};
try {
  fill("src", srcCount);
  fill("node_modules", nmCount);
  const started = performance.now();
  const paths = which === "old" ? await globList(root) : await fsRepoFiles(root).list();
  console.log(
    `${which} src=${srcCount} nm=${nmCount} files=${paths.length} ms=${(performance.now() - started).toFixed(2)}`,
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
