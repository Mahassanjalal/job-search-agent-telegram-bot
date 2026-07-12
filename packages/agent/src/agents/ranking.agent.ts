import { Agent } from "@openai/agents";
import { SYSTEM_PROMPT, OUTPUT_SCHEMA } from "../prompts/ranking-prompt.js";

export function createRankingAgent() {
  return new Agent({
    name: "RankingAgent",
    instructions: SYSTEM_PROMPT,
    outputType: OUTPUT_SCHEMA,
  });
}
