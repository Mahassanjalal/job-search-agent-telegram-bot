import { Agent } from "@openai/agents";
import { SYSTEM_PROMPT, OUTPUT_SCHEMA } from "../prompts/planner-prompt.js";

export function createPlannerAgent() {
  return new Agent({
    name: "PlannerAgent",
    instructions: SYSTEM_PROMPT,
    outputType: OUTPUT_SCHEMA,
  });
}
