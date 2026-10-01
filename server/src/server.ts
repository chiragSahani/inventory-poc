import { app } from "./app.js";
import { connect } from "./lib/db.js";
import { config } from "./lib/env.js";
import { logger } from "./lib/logger.js";

async function main(): Promise<void> {
  await connect();
  app.listen(config.PORT, () => {
    logger.info(`Listening on port ${config.PORT}`);
  });
}

main().catch((err: unknown) => {
  logger.error({ err }, "Failed to start server");
  process.exit(1);
});
