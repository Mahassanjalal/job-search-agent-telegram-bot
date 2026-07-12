import pino from "pino";
import type { ILogger } from "@job-search-bot/core";

export function createLogger(level = "info"): ILogger {
  return pino({
    level,
    transport: {
      target: "pino/file",
      options: {
        destination: 1,
      },
    },
  }) as unknown as ILogger;
}
