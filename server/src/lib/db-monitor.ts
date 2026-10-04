import type { mongo } from "mongoose";

import { logger } from "./logger.js";
import { adjustPoolCheckedOut, recordMongoCommand } from "./metrics.js";

function collectionOf(
  name: string,
  command: Record<string, unknown>,
): string | undefined {
  const direct = command[name];
  if (typeof direct === "string") return direct;
  const viaGetMore = command.collection;
  return typeof viaGetMore === "string" ? viaGetMore : undefined;
}

export function attachDbMonitor(
  client: mongo.MongoClient,
  slowMs: number,
): void {
  const collections = new Map<number, string>();

  client.on("commandStarted", (event) => {
    const collection = collectionOf(event.commandName, event.command);
    if (collection) collections.set(event.requestId, collection);
  });

  const finish = (
    requestId: number,
    command: string,
    durationMs: number,
    ok: boolean,
  ): void => {
    const collection = collections.get(requestId);
    collections.delete(requestId);
    recordMongoCommand(command, ok, durationMs / 1000);
    if (durationMs < slowMs) return;
    logger.warn(
      { event: "db.slow_command", command, collection, durationMs, ok },
      "slow mongo command",
    );
  };

  client.on("commandSucceeded", (event) =>
    finish(event.requestId, event.commandName, event.duration, true),
  );
  client.on("commandFailed", (event) =>
    finish(event.requestId, event.commandName, event.duration, false),
  );
  client.on("connectionCheckedOut", () => adjustPoolCheckedOut(1));
  client.on("connectionCheckedIn", () => adjustPoolCheckedOut(-1));
}
