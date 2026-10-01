import type { DbSession } from "../lib/db.js";
import { Setting } from "../models/Setting.js";

export async function findSettingValue(
  key: string,
  session?: DbSession,
): Promise<unknown> {
  const doc = await Setting.findById(key).session(session ?? null);
  return doc ? (doc.value as unknown) : undefined;
}
