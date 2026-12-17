export type PinKind =
  | "dockerfile"
  | "nvmrc"
  | "node-version"
  | "tool-versions"
  | "engines"
  | "ci-matrix"
  | "types-node";

export interface Pin {
  file: string;
  kind: PinKind;
  /** 1-based */
  line: number;
  /** the version text as written, e.g. `node:20-alpine`, `v16.18.0`, `^20 || ^22` */
  raw: string;
  /** lowest major found in raw */
  major: number;
}

export interface PlannedChange {
  from: string;
  to: string;
}
