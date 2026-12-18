import { join } from "node:path";
import {
  attachFutureAgiTracing,
  closeFutureAgiTracing,
  createWorkflowCheckpointer,
  FileSubagentSessionStore,
  FileWorkflowRunStore,
  resolveDefaultTraceSink,
  resolveFutureAgiTracingConfig,
  SubagentSupervisor,
  type TraceSink,
  type WorkflowCheckpointer,
} from "@future-agi/omega-core";
import { day } from "../domain/cycles";

/** Fixed, so a restart's supervisor may sweep the sessions a killed one left open. */
export const WORKER_SUPERVISOR_ID = "geranos-worker";

export interface OmegaRuns {
  /** `omega workflow list|get|evidence --run-store <this>` reads the night */
  runStore: string;
  sessionStore: string;
  traceFile: string;
  /** Future AGI Observe gets the trace too (FI_API_KEY and FI_SECRET_KEY set) */
  futureAgi: boolean;
  checkpointer: WorkflowCheckpointer;
  trace: TraceSink;
  supervisor: SubagentSupervisor;
  /** stops the supervisor and flushes the trace to Future AGI */
  close(): Promise<void>;
}

/**
 * Omega's own durable state for a night, under `runsDir`. The run store and the session store are encrypted at
 * rest with OMEGA_STORE_KEY, or with `store.key` in the Omega home when it is unset; the Omega CLI needs the same.
 */
export function omegaRuns(
  runsDir: string,
  env: Record<string, string | undefined>,
  date: Date,
): OmegaRuns {
  const runStore = join(runsDir, "workflow-runs.json");
  const sessionStore = join(runsDir, "subagent-sessions.json");
  const traceFile = env.OMEGA_TRACE_FILE?.trim() || join(runsDir, `omega-trace-${day(date)}.json`);
  // Omega's own choice of sinks (file, OTLP), then Future AGI beside them when its keys are set.
  const sink = resolveDefaultTraceSink({ ...env, OMEGA_TRACE_FILE: traceFile });
  const supervisor = new SubagentSupervisor({
    store: new FileSubagentSessionStore(sessionStore),
    supervisorId: WORKER_SUPERVISOR_ID,
  });
  return {
    runStore,
    sessionStore,
    traceFile,
    futureAgi: resolveFutureAgiTracingConfig(env) !== undefined,
    checkpointer: createWorkflowCheckpointer({ store: new FileWorkflowRunStore(runStore) }),
    trace: attachFutureAgiTracing(sink, env),
    supervisor,
    async close() {
      supervisor.dispose();
      await closeFutureAgiTracing();
    },
  };
}
