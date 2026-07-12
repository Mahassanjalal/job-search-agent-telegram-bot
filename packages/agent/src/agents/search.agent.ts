import { Agent } from "@openai/agents";
import { SYSTEM_PROMPT, OUTPUT_SCHEMA } from "../prompts/search-prompt.js";

export function createSearchAgent() {
  return new Agent({
    name: "SearchAgent",
    instructions: SYSTEM_PROMPT,
    outputType: OUTPUT_SCHEMA,
  });
}
