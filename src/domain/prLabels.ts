import type { GateStatus } from "./sonar";

/** A GitHub label as `gh label create` needs it: colour is six hex digits without the hash. */
export interface Label {
  name: string;
  color: string;
  description: string;
}

const CREW: Label = {
  name: "geranos",
  color: "3b4868",
  description: "Opened by the Geranos night crew",
};
const PASSED: Label = {
  name: "sonar-gate-passed",
  color: "3fae74",
  description: "SonarQube Cloud quality gate passed on this PR",
};
const FAILED: Label = {
  name: "sonar-gate-failed",
  color: "c0392b",
  description: "SonarQube Cloud quality gate did not pass on this PR",
};
const NOT_ANALYSED: Label = {
  name: "sonar-not-analysed",
  color: "9ba7be",
  description: "SonarQube Cloud has not analysed this PR yet",
};

const verdict = (status: GateStatus): Label =>
  status === "OK" ? PASSED : status === "NONE" ? NOT_ANALYSED : FAILED;

/** The full label set of a Geranos PR: crew, target line, and the gate verdict once there is one. */
export function prLabels(target: number, status?: GateStatus): Label[] {
  const line: Label = {
    name: `node-${target}`,
    color: "eee7d6",
    description: `Moves pinned Node versions to Node ${target}`,
  };
  return status ? [CREW, line, verdict(status)] : [CREW, line];
}
