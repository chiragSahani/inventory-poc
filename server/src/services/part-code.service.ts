import type { DbSession } from "../lib/db.js";
import { formatPartCode } from "../mappers/part.mapper.js";
import {
  bumpCounterBy,
  raiseCounter,
} from "../repositories/counter.repository.js";
import { maxSpCodeNumber } from "../repositories/part.repository.js";

export async function allocatePartCodes(
  count: number,
  session: DbSession,
): Promise<string[]> {
  if (count === 0) return [];
  await raiseCounter("part_seq", await maxSpCodeNumber(session), session);
  const end = await bumpCounterBy("part_seq", count, session);
  return Array.from({ length: count }, (_, i) =>
    formatPartCode(end - count + 1 + i),
  );
}
