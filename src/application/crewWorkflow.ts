import {
  type AgentWorkflow,
  defineWorkflow,
  inputStep,
  type JsonValue,
  type ToolDefinition,
  tool,
  toolStep,
  workflowEdge,
  workflowLoopEdge,
} from "@future-agi/omega-core";
import { MAX_FIX_LOOPS } from "../domain/ledger";

export const CREW_NODES = [
  "survey",
  "plan",
  "edit",
  "verify",
  "open-pr",
  "gate",
  "merge",
  "report",
] as const;
export type CrewNode = (typeof CREW_NODES)[number];

export const ROLE_OF: Record<CrewNode, string> = {
  survey: "Surveyor",
  plan: "Planner",
  edit: "Worker",
  verify: "Verifier",
  "open-pr": "Warden",
  gate: "Warden",
  merge: "Warden",
  report: "Scribe",
};

export type RoleCalls = Record<CrewNode, () => Promise<unknown>>;

const ANY_OBJECT = { type: "object", additionalProperties: true };
const passed = { condition: { path: "output.content.passed", equals: true } };
const otherwise = { kind: "fallback" } as const;

// The edges are the crew's handoffs. A fallback edge runs only when no other edge out of the step matched.
const HANDOFFS = [
  workflowEdge("start", "survey"),
  workflowEdge("survey", "plan"),
  workflowEdge("plan", "edit", { condition: { path: "output.content.count", gt: 0 } }),
  workflowEdge("plan", "report", otherwise),
  workflowEdge("edit", "verify"),
  workflowLoopEdge("verify", "edit", {
    until: passed.condition,
    maxPasses: MAX_FIX_LOOPS + 1,
    label: "Verifier hands failing tests back to Worker",
  }),
  workflowEdge("verify", "open-pr", passed),
  workflowEdge("verify", "report", otherwise),
  workflowEdge("open-pr", "gate"),
  workflowLoopEdge("gate", "edit", {
    until: { path: "output.content.handBack", equals: false },
    maxPasses: MAX_FIX_LOOPS + 1,
    label: "Warden hands SonarQube issues back to Worker",
  }),
  workflowEdge("gate", "merge", passed),
  workflowEdge("gate", "report", otherwise),
  workflowEdge("merge", "report"),
];

/** One repo job as an Omega workflow: a tool step per role call, wired by the handoff edges. */
export function crewWorkflow(calls: RoleCalls): {
  workflow: AgentWorkflow;
  tools: readonly ToolDefinition[];
} {
  const steps = CREW_NODES.map((id) =>
    toolStep(
      id,
      tool({
        name: id,
        description: `${ROLE_OF[id]}: ${id}`,
        inputSchema: ANY_OBJECT,
        execute: async () => (await calls[id]()) as JsonValue,
      }),
      { label: ROLE_OF[id] },
    ),
  );
  const { workflow, tools } = defineWorkflow({
    id: "geranos-crew",
    name: "Geranos crew",
    steps: [inputStep("start"), ...steps],
    edges: HANDOFFS,
    outputNodeId: "report",
  });
  return { workflow, tools };
}
