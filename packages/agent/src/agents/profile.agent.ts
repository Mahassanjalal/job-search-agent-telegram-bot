import { Agent } from "@openai/agents";
import { SYSTEM_PROMPT, OUTPUT_SCHEMA } from "../prompts/profile-prompt.js";

export function createProfileAgent() {
  return new Agent({
    name: "ProfileAgent",
    instructions: SYSTEM_PROMPT,
    outputType: OUTPUT_SCHEMA,
  });
}
