import type { NodeCycle } from "../domain/cycles";

export interface RepoFiles {
  /** repo-relative paths of every file */
  list(): Promise<string[]>;
  read(path: string): Promise<string>;
}

export interface NodeCycles {
  fetch(): Promise<NodeCycle[]>;
}
