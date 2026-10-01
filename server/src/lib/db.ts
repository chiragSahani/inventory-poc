import mongoose, { type ClientSession } from "mongoose";

import { config } from "./env.js";

export type DbSession = ClientSession;

export async function connect(): Promise<void> {
  await mongoose.connect(config.MONGO_URI);
}

export async function disconnect(): Promise<void> {
  await mongoose.disconnect();
}

export async function withTransaction<T>(
  fn: (session: DbSession) => Promise<T>,
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
}
