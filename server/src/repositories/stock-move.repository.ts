import { isObjectIdOrHexString, type HydratedDocument, type Types } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { StockMove, type StockMoveDoc } from "../models/StockMove.js";
import type { MoveInsertDoc } from "../types/stock-move.types.js";

async function sumRows(
  match: Record<string, unknown>,
  session?: DbSession,
): Promise<number> {
  const [row] = await StockMove.aggregate<{ _id: null; total: number }>([
    { $match: match },
    { $group: { _id: null, total: { $sum: "$qty" } } },
  ]).session(session ?? null);
  return row?.total ?? 0;
}

export async function sumQtyBySku(
  sku: string,
  session?: DbSession,
): Promise<number> {
  return sumRows({ sku }, session);
}

export async function sumIssuedSince(
  sku: string,
  since: Date,
  session?: DbSession,
): Promise<number> {
  return sumRows(
    { sku, type: { $in: ["issue", "reversal"] }, created_at: { $gt: since } },
    session,
  );
}

export async function insertMove(
  doc: MoveInsertDoc,
  session?: DbSession,
): Promise<HydratedDocument<StockMoveDoc>> {
  const [created] = await StockMove.create([doc], { session });
  return created;
}

export async function listMovesBySku(
  sku: string,
  page: number,
  limit: number,
  session?: DbSession,
): Promise<{ docs: HydratedDocument<StockMoveDoc>[]; total: number }> {
  const [docs, total] = await Promise.all([
    StockMove.find({ sku })
      .sort({ created_at: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .session(session ?? null),
    StockMove.countDocuments({ sku }).session(session ?? null),
  ]);
  return { docs, total };
}

export async function sumReceiveCost(
  sku: string,
  session?: DbSession,
): Promise<{ num: Types.Decimal128; den: number } | null> {
  const [row] = await StockMove.aggregate<{
    _id: null;
    num: Types.Decimal128;
    den: number;
  }>([
    { $match: { sku, type: "receive", unit_cost: { $ne: null } } },
    {
      $group: {
        _id: null,
        num: { $sum: { $multiply: ["$qty", "$unit_cost"] } },
        den: { $sum: "$qty" },
      },
    },
  ]).session(session ?? null);
  return row ? { num: row.num, den: row.den } : null;
}

export async function insertMoves(
  docs: MoveInsertDoc[],
  session?: DbSession,
): Promise<void> {
  await StockMove.insertMany(docs, { session });
}

export async function sumQtyBySkus(
  skus: string[],
  session?: DbSession,
): Promise<Map<string, number>> {
  const rows = await StockMove.aggregate<{ _id: string; total: number }>([
    { $match: { sku: { $in: skus } } },
    { $group: { _id: "$sku", total: { $sum: "$qty" } } },
  ]).session(session ?? null);
  return new Map(rows.map((r) => [r._id, r.total]));
}

export async function findMoveById(
  id: string,
  session?: DbSession,
): Promise<HydratedDocument<StockMoveDoc> | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return StockMove.findById(id).session(session ?? null);
}

// Units moved since a given movement, newest first order: later in time, or the same instant and a later id.
export async function sumNewerThan(
  sku: string,
  than: { created_at: Date; _id: Types.ObjectId },
): Promise<number> {
  return sumRows({
    sku,
    $or: [
      { created_at: { $gt: than.created_at } },
      { created_at: than.created_at, _id: { $gt: than._id } },
    ],
  });
}

/**
 * Puts the invoice's rate on receipts that were scanned in without one, so the weighted average cost counts
 * them. Quantities are never touched.
 */
export async function fillReceiptCost(ref: string, sku: string, rate: string, session: DbSession): Promise<void> {
  await StockMove.updateMany({ ref, sku, type: "receive", unit_cost: null }, { $set: { unit_cost: rate } }, { session });
}
