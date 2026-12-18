import { afterAll, describe, expect, test } from "bun:test";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileLedger } from "../../src/adapters/fileLedger";
import { sha256 } from "../../src/adapters/sha256";
import { jobKey, type LedgerEntry } from "../../src/domain/ledger";

const dir = mkdtempSync(join(tmpdir(), "geranos-ledger-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let n = 0;
const fresh = () => join(dir, `ledger-${n++}.jsonl`);

const entry = (step: LedgerEntry["step"], phase: LedgerEntry["phase"]): LedgerEntry => ({
  key: jobKey(sha256, "a/b", 22, step),
  repo: "a/b",
  target: 22,
  step,
  attempt: 1,
  phase,
  ...(phase === "done" ? { output: { content: { ok: true } } } : {}),
});

describe("fileLedger", () => {
  test("missing file loads as empty", async () =>
    expect(await fileLedger(fresh()).load()).toEqual([]));

  test("appends one JSON line per entry and loads them back in order", async () => {
    const path = fresh();
    const ledger = fileLedger(path);
    const entries = [entry("survey", "started"), entry("survey", "done"), entry("edit", "started")];
    for (const e of entries) await ledger.append(e);
    expect(readFileSync(path, "utf8").trimEnd().split("\n")).toHaveLength(3);
    expect(await fileLedger(path).load()).toEqual(entries);
  });

  test("concurrent appends never interleave", async () => {
    const path = fresh();
    const ledger = fileLedger(path);
    const many = Array.from({ length: 50 }, (_, i) => ({
      ...entry("survey", "started"),
      attempt: i + 1,
    }));
    await Promise.all(many.map((e) => ledger.append(e)));
    expect((await ledger.load()).map((e) => e.attempt)).toEqual(many.map((e) => e.attempt));
  });

  test("a torn last line from a crash mid-write is dropped", async () => {
    const path = fresh();
    await fileLedger(path).append(entry("survey", "started"));
    appendFileSync(path, '{"key":"abc","repo":');
    expect(await fileLedger(path).load()).toEqual([entry("survey", "started")]);
  });

  test("after a torn line the next append starts clean", async () => {
    const path = fresh();
    appendFileSync(path, '{"key":"abc"');
    const ledger = fileLedger(path);
    expect(await ledger.load()).toEqual([]);
    await ledger.append(entry("edit", "started"));
    expect(await fileLedger(path).load()).toEqual([entry("edit", "started")]);
  });

  test("a bad line in the middle fails loudly", async () => {
    const path = fresh();
    appendFileSync(path, "not json\n");
    await fileLedger(path).append(entry("survey", "started"));
    await expect(fileLedger(path).load()).rejects.toThrow(/line 1/);
  });
});
