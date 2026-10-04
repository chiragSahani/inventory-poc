import mongoose, { type ClientSession } from "mongoose";

import { attachDbMonitor } from "./db-monitor.js";
import { config } from "./env.js";
import { recordTransaction } from "./metrics.js";
import { withSpan } from "./telemetry.js";

export type DbSession = ClientSession;

export async function connect(): Promise<void> {
  await mongoose.connect(config.MONGO_URI, { monitorCommands: true });
  attachDbMonitor(mongoose.connection.getClient(), config.MONGO_SLOW_MS);
}

export async function disconnect(): Promise<void> {
  await mongoose.disconnect();
}

export async function withTransaction<T>(
  fn: (session: DbSession) => Promise<T>,
): Promise<T> {
  return withSpan("db.transaction", async (span) => {
    const session = await mongoose.startSession();
    let attempts = 0;
    try {
      let result: T | undefined;
      await session.withTransaction(async () => {
        attempts += 1;
        result = await fn(session);
      });
      recordTransaction("committed", attempts - 1);
      return result as T;
    } catch (err) {
      recordTransaction("failed", Math.max(attempts - 1, 0));
      throw err;
    } finally {
      span.setAttribute("db.transaction.attempts", attempts);
      await session.endSession();
    }
  });
}

export async function isPrimaryReady(timeoutMs: number): Promise<boolean> {
  const db = mongoose.connection.db;
  if (mongoose.connection.readyState !== 1 || !db) return false;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const hello = db
    .admin()
    .command({ hello: 1 })
    .then((reply) => reply.isWritablePrimary === true)
    .catch(() => false);
  try {
    return await Promise.race([hello, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
