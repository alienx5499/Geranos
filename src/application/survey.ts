import { isDead, targetMajor } from "../domain/cycles";
import { isPinFile, parsePins } from "../domain/parsers";
import type { Pin } from "../domain/pin";
import { planPinChange } from "../domain/plan";
import { isSonarSetup, mayHoldSonarSetup } from "../domain/sonarSetup";
import { byCodeUnit } from "../domain/text";
import type { NodeCycles, RepoFiles } from "./ports";

export interface SurveyedPin extends Pin {
  dead: boolean;
  /** new value for `raw`, null when the pin is fine */
  replacement: string | null;
}

export interface PinsReport {
  repo: string;
  target: number;
  deadPins: number;
  pins: SurveyedPin[];
  /** the repo already runs a SonarQube scan (properties file or a workflow that mentions sonar) */
  sonarConfigured: boolean;
}

export async function survey(
  deps: { files: RepoFiles; cycles: NodeCycles },
  repo: string,
  today: Date,
): Promise<PinsReport> {
  const [cycles, paths] = await Promise.all([deps.cycles.fetch(), deps.files.list()]);
  const target = targetMajor(cycles, today);
  const deadMajors = new Set(cycles.filter((c) => isDead(c, today)).map((c) => c.cycle));

  // a workflow is read for its pins and for a sonar scan: one read serves both
  const reads = new Map<string, Promise<string>>();
  const read = (p: string) => {
    const text = reads.get(p) ?? deps.files.read(p);
    reads.set(p, text);
    return text;
  };
  const [perFile, sonar] = await Promise.all([
    Promise.all(
      paths
        .filter(isPinFile)
        .sort(byCodeUnit)
        .map(async (p) => parsePins(p, await read(p))),
    ),
    Promise.all(paths.filter(mayHoldSonarSetup).map(async (p) => isSonarSetup(p, await read(p)))),
  ]);
  const pins = perFile.flat().map((pin): SurveyedPin => {
    const dead = deadMajors.has(pin.major);
    return { ...pin, dead, replacement: dead ? (planPinChange(pin, target)?.to ?? null) : null };
  });
  return {
    repo,
    target,
    deadPins: pins.filter((p) => p.dead).length,
    pins,
    sonarConfigured: sonar.includes(true),
  };
}
