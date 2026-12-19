import type { TirionCall } from "../../src/adapters/tirion";
import type { EditTask } from "../../src/application/ports";

/** A Tirion call and an edit task shared by the Tirion adapter tests. */
export const call = (prompt: string): TirionCall => ({
  prompt,
  worktree: "/wt",
  sessionId: "geranos-00e630cb4bec07f4",
  resultFile: "/runs/tirion/geranos-00e630cb4bec07f4.json",
  timeoutS: 1500,
});

export const task: EditTask = {
  repo: "o/r",
  target: 24,
  attempt: 2,
  key: "00e630cb4bec07f4",
  failing: ["src/a.test.ts > adds"],
  issues: [],
  setup: [],
  edits: [
    {
      file: "Dockerfile",
      kind: "dockerfile",
      line: 1,
      raw: "node:20-alpine",
      major: 20,
      dead: true,
      replacement: "node:24-alpine",
    },
  ],
};
