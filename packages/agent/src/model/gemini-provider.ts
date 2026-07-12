import { setDefaultModelProvider, setOpenAIAPI, setTracingDisabled, OpenAIProvider } from "@openai/agents";
/**
 * Configures the OpenAI Agents SDK to use Google Gemini via its
 * OpenAI-compatible endpoint.
 *
 * Gemini supports the OpenAI Chat Completions API format at:
 *   https://generativelanguage.googleapis.com/v1beta/openai/
 *
 * Uses Chat Completions mode since Gemini implements the OpenAI
 * chat completions wire format, not the Responses API.
 * Model name maps to Gemini models: "gemini-2.0-flash", "gemini-2.5-pro", etc.
 */
export function configureGeminiProvider(apiKey: string, model = "gemini-2.5-flash"): void {
  setOpenAIAPI("chat_completions");
  setTracingDisabled(true);
  // The SDK resolves the model name via the OPENAI_DEFAULT_MODEL env var when the
  // Agent doesn't specify one. If we don't set it, the SDK defaults to "gpt-4o",
  // which Gemini's OpenAI-compatible endpoint rejects — so every agent run fails.
  process.env.OPENAI_DEFAULT_MODEL = model;

  const provider = new OpenAIProvider({
    apiKey,
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    
  });

  setDefaultModelProvider(provider);
}
