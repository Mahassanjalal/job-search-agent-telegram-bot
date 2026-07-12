import pino from "pino";
import type { ILogger } from "@job-search-bot/core";

/**
 * Creates a logger that pretty-prints to stdout for readable console output
 * (timestamp, level, module, and a single-line message). Falls back to plain
 * JSON transport if pino-pretty is unavailable so logging never crashes startup.
 */
export function createLogger(level = "info"): ILogger {
  let instance: pino.Logger;
  try {
    instance = pino({
      level,
      transport: {
        target: "pino-pretty",
        options: {
          destination: 1,
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname",
        },
      },
    });
  } catch {
    instance = pino({ level, transport: { target: "pino/file", options: { destination: 1 } } });
  }
  return instance as unknown as ILogger;
}
