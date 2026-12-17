import { getEnv } from "@job-search-bot/config";
import {
  PrismaNotificationOutboxRepository,
  disconnectPrisma,
} from "@job-search-bot/infrastructure";

async function main(): Promise<void> {
  getEnv();
  const repository = new PrismaNotificationOutboxRepository();
  const [command, ...args] = process.argv.slice(2);

  try {
    if (command === "list-dead") {
      const limit = args[0] === undefined ? 20 : Number(args[0]);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new Error("Limit must be an integer between 1 and 100.");
      }
      const result = await repository.listDead(limit);
      if (!result.ok) throw result.error;
      process.stdout.write(JSON.stringify(result.value, null, 2) + "\n");
      return;
    }

    if (command === "requeue-dead") {
      const id = args[0];
      if (!id || args.length !== 1) {
        throw new Error("Usage: notifications:admin -- requeue-dead <outbox-id>");
      }
      const result = await repository.requeueDead(id, new Date());
      if (!result.ok) throw result.error;
      process.stdout.write(
        result.value
          ? `Requeued notification ${id}. The worker will retry it.\n`
          : "No dead-letter notification found for that ID.\n",
      );
      return;
    }

    throw new Error("Usage: notifications:admin -- list-dead [limit] | requeue-dead <outbox-id>");
  } finally {
    await disconnectPrisma();
  }
}

main().catch((error) => {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
  process.exitCode = 1;
});
