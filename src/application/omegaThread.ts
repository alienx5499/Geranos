import {
  WORKFLOW_CHECKPOINT_RUNNING_METADATA_KEY,
  type WorkflowCheckpointer,
  workflowRunCheckpoint,
} from "@future-agi/omega-core";
import type { SavedStep } from "../domain/nightLog";

/** The thread's newest run when its process stopped mid-way, with the steps its last saved round holds. */
export interface StoppedRun {
  runId: string;
  steps: SavedStep[];
  next: readonly string[];
}

/**
 * The same test Omega's checkpointer makes before it resumes a thread (`workflow-thread-checkpointer.ts`,
 * `runWorkflowOnThreadUnmarked`): a run saved as failed that still carries the running marker was cut off, and the
 * next run on the thread continues it from its latest checkpoint. Null otherwise: a new run starts.
 */
export async function stoppedRun(
  checkpointer: WorkflowCheckpointer,
  threadId: string,
): Promise<StoppedRun | null> {
  const head = (await checkpointer.store.listByThread?.(threadId, { limit: 1 }))?.[0];
  if (
    head?.status !== "failed" ||
    head.metadata?.[WORKFLOW_CHECKPOINT_RUNNING_METADATA_KEY] === undefined
  )
    return null;
  const checkpoint = workflowRunCheckpoint(head, "latest");
  const steps = checkpoint.state.steps;
  return {
    runId: head.id,
    steps: Array.isArray(steps) ? (steps as unknown as SavedStep[]) : [],
    next: checkpoint.nextNodeIds,
  };
}
