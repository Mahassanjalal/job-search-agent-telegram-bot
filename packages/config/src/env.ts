import { z } from "zod";
import dotenv from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

function findEnvPath(): string | undefined {
  let dir = process.cwd();
  for (let i = 0; i < 5; i++) {
    const candidate = resolve(dir, ".env");
    if (existsSync(candidate)) return candidate;
    const parent = resolve(dir, "..");
    if (parent === dir) return undefined;
    dir = parent;
  }
  return undefined;
}
const envPath = findEnvPath();
if (envPath) dotenv.config({ path: envPath });

export const EnvSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1, "TELEGRAM_BOT_TOKEN is required"),
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  DATABASE_URL: z.string().default("file:./dev.db"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  SERPAPI_API_KEY: z.string().optional(),
  PLAYWRIGHT_HEADLESS: z.enum(["true", "false"]).default("true"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  HEALTH_PORT: z.coerce.number().int().min(1).max(65_534).default(8080),
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65_535).default(8081),
  RETENTION_CONVERSATION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),
  RETENTION_SAVED_SEARCH_DAYS: z.coerce.number().int().min(1).max(3650).default(365),
  RETENTION_SEARCH_HISTORY_DAYS: z.coerce.number().int().min(1).max(3650).default(365),
  RETENTION_USAGE_METRIC_DAYS: z.coerce.number().int().min(1).max(3650).default(365),
  RETENTION_SENT_NOTIFICATION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),
  RETENTION_DEAD_NOTIFICATION_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
});
export type Env = z.infer<typeof EnvSchema>;
let cachedEnv: Env | undefined;
export function getEnv(): Env {
  if (cachedEnv === undefined) {
    const result = EnvSchema.safeParse(process.env);
    if (!result.success) {
      const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
      throw new Error(`Invalid environment configuration:\n${issues.join("\n")}`);
    }
    cachedEnv = result.data;
  }
  return cachedEnv;
}
