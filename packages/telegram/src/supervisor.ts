import { spawn, type ChildProcess } from "node:child_process";

const processes = [
  {
    name: "telegram-bot",
    args: ["--filter", "@job-search-bot/telegram", "start"],
  },
  {
    name: "notification-worker",
    args: ["--filter", "@job-search-bot/telegram", "start:worker"],
  },
] as const;

const children: ChildProcess[] = [];
let stopping = false;
let shutdownTimer: NodeJS.Timeout | undefined;

function terminate(signal: NodeJS.Signals): void {
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  }
}

function shutdown(signal: NodeJS.Signals): void {
  if (stopping) return;
  stopping = true;
  terminate(signal);
  shutdownTimer = setTimeout(() => terminate("SIGKILL"), 10_000);
  shutdownTimer.unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

async function main(): Promise<void> {
  const exits: Promise<{ code: number | null; signal: NodeJS.Signals | null }>[] = [];

  for (const processSpec of processes) {
    const child = spawn("pnpm", processSpec.args, {
      stdio: "inherit",
      env: process.env,
    });
    children.push(child);
    exits.push(new Promise((resolve) => {
      child.once("error", (error) => {
        process.stderr.write(`[${processSpec.name}] failed to start: ${error.message}\n`);
        resolve({ code: 1, signal: null });
      });
      child.once("close", (code, signal) => resolve({ code, signal }));
    }));
  }

  const firstExit = await Promise.race(exits);
  if (!stopping) {
    stopping = true;
    terminate("SIGTERM");
  }

  await Promise.all(exits);
  if (shutdownTimer) clearTimeout(shutdownTimer);

  if (firstExit.signal) {
    process.exitCode = firstExit.signal === "SIGINT" || firstExit.signal === "SIGTERM" ? 0 : 1;
  } else {
    process.exitCode = firstExit.code ?? 1;
  }
}

main().catch((error) => {
  process.stderr.write(`Service supervisor failed: ${error instanceof Error ? error.message : String(error)}\n`);
  shutdown("SIGTERM");
  process.exitCode = 1;
});
