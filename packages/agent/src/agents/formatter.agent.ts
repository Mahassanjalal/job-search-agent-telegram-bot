import { Agent } from "@openai/agents";
import { SYSTEM_PROMPT, OUTPUT_SCHEMA } from "../prompts/formatter-prompt.js";

export function createFormatterAgent() {
  return new Agent({
    name: "FormatterAgent",
    instructions: SYSTEM_PROMPT,
    outputType: OUTPUT_SCHEMA,
  });
}
