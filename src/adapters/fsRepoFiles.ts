import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { RepoFiles } from "../application/ports";

const SKIPPED = new Set(["node_modules", ".git"]);

export const fsRepoFiles = (root: string): RepoFiles => ({
  async list() {
    const paths: string[] = [];
    for await (const p of new Bun.Glob("**/*").scan({ cwd: root, dot: true, onlyFiles: true })) {
      if (!p.split("/").some((s) => SKIPPED.has(s))) paths.push(p);
    }
    return paths;
  },
  read: (path) => readFile(join(root, path), "utf8"),
});
