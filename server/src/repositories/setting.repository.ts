import type { DbSession } from "../lib/db.js";
import { Setting } from "../models/Setting.js";

export async function saveSettingValue(key: string, value: unknown): Promise<void> {
  await Setting.updateOne({ _id: key }, { $set: { value } }, { upsert: true });
}

export async function findSettingValue(
  key: string,
  session?: DbSession,
): Promise<unknown> {
  const doc = await Setting.findById(key).session(session ?? null);
  return doc ? (doc.value as unknown) : undefined;
}

/**
 * Takes a named lease for `ttlMs` unless another holder has it. Used so only one server process runs a
 * timed job. The lease is not released: it runs out, which keeps a crashed holder from blocking the job.
 */
export async function claimLease(key: string, ttlMs: number, now = new Date()): Promise<boolean> {
  try {
    const res = await Setting.updateOne(
      { _id: key, $or: [{ value: { $exists: false } }, { "value.until": { $lte: now } }] },
      { $set: { value: { until: new Date(now.getTime() + ttlMs) } } },
      { upsert: true },
    );
    return res.modifiedCount + res.upsertedCount > 0;
  } catch (err) {
    // A live lease makes the upsert collide with the existing document.
    if (err instanceof Error && "code" in err && err.code === 11000) return false;
    throw err;
  }
}
