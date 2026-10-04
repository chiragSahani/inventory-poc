import { connect, disconnect } from "../src/lib/db.js";
import { logger } from "../src/lib/logger.js";
import { recomputeAll } from "../src/services/insight.service.js";

async function main(): Promise<void> {
  await connect();
  const { parts } = await recomputeAll();
  logger.info(`Insights worked out for ${parts} parts.`);
  await disconnect();
}

main().catch((err: unknown) => {
  logger.error({ err }, "Failed to run insights");
  process.exit(1);
});
