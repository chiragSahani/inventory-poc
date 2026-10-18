import { isObjectIdOrHexString, type HydratedDocument, type PipelineStage, type Types } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { Part } from "../models/Part.js";
import { StockMove, type StockMoveDoc } from "../models/StockMove.js";
import type { StockMoveLean } from "../mappers/stock-move.mapper.js";
import type { MoveInsertDoc } from "../types/stock-move.types.js";

/**
 * Pipeline stages for a parts aggregate: puts the ledger sum on every part as `as`, working out all stock in
 * one pass over stock_moves instead of one lookup per part. Only `keep` is carried through, so a caller that
 * needs the full document looks it up again for the rows it shows. Stock for codes that are not parts is dropped.
 */
export function withLedgerSum(keep: string[], as: string): PipelineStage[] {
  return [
    { $addFields: { isPart: 1 } },
    { $unionWith: { coll: "stock_moves", pipeline: [{ $group: { _id: "$sku", total: { $sum: "$qty" } } }] } },
    {
      $group: {
        _id: "$_id",
        isPart: { $max: "$isPart" },
        ...Object.fromEntries(keep.map((f) => [f, { $max: `$${f}` }])),
        [as]: { $sum: "$total" },
      },
    },
    { $match: { isPart: 1 } },
    { $project: { isPart: 0 } },
  ];
}

// Sets `field` to the level a part is reordered at: the one typed in, else the one worked out from its use (0
// before there is any). Every low-stock list uses this, so they all agree with the dashboard.
export function withReorderLevel(field: string): PipelineStage[] {
  return [
    {
      $lookup: {
        from: "part_insights",
        localField: "_id",
        foreignField: "_id",
        pipeline: [{ $project: { reorder_point: 1 } }],
        as: "insight",
      },
    },
    { $addFields: { [field]: { $ifNull: [`$${field}`, { $ifNull: [{ $first: "$insight.reorder_point" }, 0] }] } } },
    { $project: { insight: 0 } },
  ];
}

// Out of stock, or at or below a reorder level above zero.
export const needsReorder = (onHand: string, level: string): PipelineStage.Match => ({
  $match: { $expr: { $and: [{ $lte: [onHand, level] }, { $or: [{ $gt: [level, 0] }, { $lte: [onHand, 0] }] }] } },
});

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
): Promise<{ docs: StockMoveLean[]; total: number }> {
  const [docs, total] = await Promise.all([
    StockMove.find({ sku })
      .sort({ created_at: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .session(session ?? null)
      .lean<StockMoveLean[]>(),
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

export async function sumReceiveCostBySkus(
  skus: string[],
): Promise<Map<string, { num: Types.Decimal128; den: number }>> {
  const rows = await StockMove.aggregate<{ _id: string; num: Types.Decimal128; den: number }>([
    { $match: { sku: { $in: skus }, type: "receive", unit_cost: { $ne: null } } },
    {
      $group: {
        _id: "$sku",
        num: { $sum: { $multiply: ["$qty", "$unit_cost"] } },
        den: { $sum: "$qty" },
      },
    },
  ]);
  return new Map(rows.map((r) => [r._id, { num: r.num, den: r.den }]));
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

/** Sets each part's kept balance back to its ledger sum where they differ. Returns the parts it corrected. */
export async function rebuildOnHand(session: DbSession): Promise<string[]> {
  const [sums, parts] = await Promise.all([
    StockMove.aggregate<{ _id: string; total: number }>([{ $group: { _id: "$sku", total: { $sum: "$qty" } } }]).session(session),
    Part.find({}, { on_hand: 1 }).session(session).lean<{ _id: string; on_hand?: number }[]>(),
  ]);
  const ledger = new Map(sums.map((r) => [r._id, r.total]));
  const drifted = parts.filter((p) => p.on_hand !== (ledger.get(p._id) ?? 0));
  if (drifted.length > 0) {
    const ops = drifted.map((p) => ({ updateOne: { filter: { _id: p._id }, update: { $set: { on_hand: ledger.get(p._id) ?? 0 } } } }));
    await Part.bulkWrite(ops as unknown as Parameters<typeof Part.bulkWrite>[0], { session });
  }
  return drifted.map((p) => p._id);
}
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
