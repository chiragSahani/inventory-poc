import { recordStockUnits } from "../lib/business-metrics.js";
import type { DbSession } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import { toStockMoveDto } from "../mappers/stock-move.mapper.js";
import { findPartById } from "../repositories/part.repository.js";
import { markReordersReceived } from "../repositories/reorder.repository.js";
import {
  insertMove,
  listMovesBySku,
  sumIssuedSince,
  sumQtyBySku,
  sumReceiveCost,
} from "../repositories/stock-move.repository.js";
import type {
  RecordedMoveDto,
  RecordMoveInput,
  StockMoveDto,
} from "../types/stock-move.types.js";
import { AppError } from "../util/app-error.js";

const USUAL_WINDOW_DAYS = 91;
const USUAL_WINDOW_WEEKS = 13;

export async function getStockOnHand(sku: string): Promise<number> {
  return sumQtyBySku(sku);
}

export async function usualWeek(
  sku: string,
  session?: DbSession,
): Promise<number> {
  const since = new Date(Date.now() - USUAL_WINDOW_DAYS * 86_400_000);
  const total = await sumIssuedSince(sku, since, session);
  return -total / USUAL_WINDOW_WEEKS;
}

export async function partCost(
  sku: string,
  session?: DbSession,
): Promise<number | null> {
  const row = await sumReceiveCost(sku, session);
  if (!row || row.den === 0) return null;
  return Math.round((Number(row.num.toString()) / row.den) * 100) / 100;
}

async function requirePart(sku: string): Promise<void> {
  const part = await findPartById(sku);
  if (!part) throw new AppError("NOT_FOUND", 404, "Part not found.");
}

export async function recordMove(
  input: RecordMoveInput,
): Promise<RecordedMoveDto> {
  await requirePart(input.sku);
  const doc = await insertMove({
    sku: input.sku,
    qty: input.qty,
    type: input.type,
    ref: input.ref,
    by_user: input.byUser,
  });
  if (input.type === "receive") await markReordersReceived(input.sku);
  const onHand = await sumQtyBySku(input.sku);
  recordStockUnits(input.type, input.qty);
  logger.info(
    {
      event: "stock.move.recorded",
      sku: input.sku,
      type: input.type,
      qty: input.qty,
      userId: input.byUser,
    },
    "stock.move.recorded",
  );
  return { ...toStockMoveDto(doc), onHand };
}

export async function listMoves(
  sku: string,
  page: number,
  limit: number,
): Promise<{ items: StockMoveDto[]; total: number }> {
  await requirePart(sku);
  const { docs, total } = await listMovesBySku(sku, page, limit);
  return { items: docs.map(toStockMoveDto), total };
}
