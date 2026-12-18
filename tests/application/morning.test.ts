import { describe, expect, test } from "bun:test";
import { writeMorningReport } from "../../src/application/morning";
import type { LedgerEntry } from "../../src/domain/ledger";
import type { MorningReport } from "../../src/domain/morningReport";
import { cycles, TODAY } from "../support/cycles";

describe("writeMorningReport", () => {
  test("builds the report from the ledger it loads and files it at the desk", async () => {
    const entries: LedgerEntry[] = [
      {
        key: "k",
        repo: "acme/api",
        target: 24,
        step: "report",
        attempt: 1,
        phase: "done",
        output: { content: { outcome: "gate-blocked" } },
      },
    ];
    const filed: MorningReport[] = [];
    const out = await writeMorningReport(
      {
        ledger: { load: async () => entries, append: async () => {} },
        desk: {
          publish: async (r) => {
            filed.push(r);
            return ["runs/2026-12-18.md"];
          },
        },
      },
      { date: TODAY, target: 24, repos: ["acme/api"], reports: [], stubs: ["s"], cycles },
    );
    expect(out.paths).toEqual(["runs/2026-12-18.md"]);
    expect(filed).toEqual([out.report]);
    expect(out.report.repos[0]?.outcome).toBe("gate-blocked");
    expect(out.report.stubs).toEqual(["s"]);
  });
});
