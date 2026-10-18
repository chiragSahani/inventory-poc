import { recordStockUnits } from "../lib/business-metrics.js";
import { withTransaction, type DbSession } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import { toStockMoveDto } from "../mappers/stock-move.mapper.js";
import { findPartById } from "../repositories/part.repository.js";
import { markReordersReceived } from "../repositories/reorder.repository.js";
import {
  insertMove,
  listMovesBySku,
  rebuildOnHand,
  sumIssuedSince,
  sumNewerThan,
  sumQtyBySku,
  sumReceiveCost,
  sumReceiveCostBySkus,
} from "../repositories/stock-move.repository.js";
import type {
  RecordedMoveDto,
  RecordMoveInput,
  StockMoveDto,
} from "../types/stock-move.types.js";
import { syncPoReceipts } from "./purchase-order-flow.service.js";
import { namesByIds } from "../repositories/user.repository.js";
import { AppError } from "../util/app-error.js";

const PO_REF = /^PO-\d+$/;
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

export async function partCosts(skus: string[]): Promise<Map<string, number>> {
  const rows = await sumReceiveCostBySkus(skus);
  const out = new Map<string, number>();
  for (const [sku, { num, den }] of rows) {
    if (den !== 0) out.set(sku, Math.round((Number(num.toString()) / den) * 100) / 100);
  }
  return out;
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
  if (input.type === "receive" && input.ref && PO_REF.test(input.ref)) await syncPoReceipts(input.ref);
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
  const first = docs[0];
  const names = await namesByIds(docs.flatMap((d) => (d.by_user ? [d.by_user.toString()] : [])));
  let after = first ? (await sumQtyBySku(sku)) - (await sumNewerThan(sku, { created_at: first.created_at, _id: first._id })) : 0;
  const items = docs.map((d) => {
    const dto = toStockMoveDto(d);
    const row = { ...dto, before: after - d.qty, after, ...(d.by_user && names.has(d.by_user.toString()) ? { byName: names.get(d.by_user.toString()) } : {}) };
    after -= d.qty;
    return row;
  });
  return { items, total };
}

/** Puts every part's kept balance back to its ledger sum. Runs at start-up (which also fills it in the first time) and nightly. */
export async function repairOnHand(): Promise<void> {
  const fixed = await withTransaction((session) => rebuildOnHand(session));
  if (fixed.length > 0) logger.warn({ count: fixed.length, parts: fixed.slice(0, 20) }, "stock.on_hand_repaired");
}
