import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { RepoFiles } from "../application/ports";

const SKIPPED = new Set(["node_modules", ".git"]);

/** Regular files under `dir`; skipped folders are never opened, and symlinks are not followed or listed. */
async function walk(root: string, dir: string): Promise<string[]> {
  const entries = await readdir(join(root, dir), { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((e) => {
      const path = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) return SKIPPED.has(e.name) ? [] : walk(root, path);
      return e.isFile() ? [path] : [];
    }),
  );
  return nested.flat();
}

export const fsRepoFiles = (root: string): RepoFiles => ({
  list: () => walk(root, ""),
  read: (path) => readFile(join(root, path), "utf8"),
});
