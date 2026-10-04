import { formatPartCode } from "../mappers/part.mapper.js";
import { readCounter } from "../repositories/counter.repository.js";
import {
  deletePartById,
  findPartById,
  maxSpCodeNumber,
  partHasHistory,
} from "../repositories/part.repository.js";
import { AppError } from "../util/app-error.js";

/** The code the next new part will get. Read only: the number is taken when the part is saved. */
export async function nextPartCode(): Promise<string> {
  const used = Math.max(await readCounter("part_seq"), await maxSpCodeNumber());
  return formatPartCode(used + 1);
}

// The stock ledger is append-only, so a part with any history stays. Only a part nothing refers to can go.
export async function deletePart(sku: string): Promise<void> {
  if (!(await findPartById(sku))) throw new AppError("NOT_FOUND", 404, "Part not found.");
  if (await partHasHistory(sku)) {
    throw new AppError("PART_HAS_HISTORY", 409, "This part has stock history, so it can't be deleted.");
  }
  await deletePartById(sku);
}
