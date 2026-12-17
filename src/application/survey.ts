import { isDead, targetMajor } from "../domain/cycles";
import { isPinFile, parsePins } from "../domain/parsers";
import type { Pin } from "../domain/pin";
import { planPinChange } from "../domain/plan";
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
}

export async function survey(
  deps: { files: RepoFiles; cycles: NodeCycles },
  repo: string,
  today: Date,
): Promise<PinsReport> {
  const [cycles, paths] = await Promise.all([deps.cycles.fetch(), deps.files.list()]);
  const target = targetMajor(cycles, today);
  const deadMajors = new Set(cycles.filter((c) => isDead(c, today)).map((c) => c.cycle));

  const perFile = await Promise.all(
    paths
      .filter(isPinFile)
      .sort()
      .map(async (p) => parsePins(p, await deps.files.read(p))),
  );
  const pins = perFile.flat().map((pin): SurveyedPin => {
    const dead = deadMajors.has(pin.major);
    return { ...pin, dead, replacement: dead ? (planPinChange(pin, target)?.to ?? null) : null };
  });
  return { repo, target, deadPins: pins.filter((p) => p.dead).length, pins };
}
