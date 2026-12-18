import { buildMorningReport, type MorningReport, type NightRecord } from "../domain/morningReport";
import type { JobLedger, ReportDesk } from "./ports";

/** Scribe, end of night: read the whole ledger once, build the morning report, file it. */
export async function writeMorningReport(
  deps: { ledger: JobLedger; desk: ReportDesk },
  night: Omit<NightRecord, "entries">,
): Promise<{ report: MorningReport; paths: string[] }> {
  const report = buildMorningReport({ ...night, entries: await deps.ledger.load() });
  return { report, paths: await deps.desk.publish(report) };
}
