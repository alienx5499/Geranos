import { open, readFile, truncate } from "node:fs/promises";
import type { JobLedger } from "../application/ports";
import type { LedgerEntry } from "../domain/ledger";

const readOrEmpty = (path: string) =>
  readFile(path, "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return "";
    throw e;
  });

/** JSON lines; each append is fsynced before it resolves, so a resolved append survives a kill. */
export function fileLedger(path: string): JobLedger {
  let tail: Promise<void> = Promise.resolve();
  const write = async (line: string) => {
    const fh = await open(path, "a");
    try {
      await fh.write(line);
      await fh.sync();
    } finally {
      await fh.close();
    }
  };
  return {
    async load() {
      const text = await readOrEmpty(path);
      const end = text.lastIndexOf("\n") + 1;
      // A kill mid-append leaves a line without its newline; that step was never acknowledged, so cut it off.
      if (end < text.length) await truncate(path, Buffer.byteLength(text.slice(0, end)));
      return text
        .slice(0, end)
        .split("\n")
        .slice(0, -1)
        .map((line, i): LedgerEntry => {
          try {
            return JSON.parse(line);
          } catch {
            throw new Error(`ledger ${path}: line ${i + 1} is not JSON`);
          }
        });
    },
    // Appends queue behind each other so concurrent jobs never interleave bytes in one line.
    append(entry) {
      const run = tail.then(() => write(`${JSON.stringify(entry)}\n`));
      tail = run.catch(() => {});
      return run;
    },
  };
}
