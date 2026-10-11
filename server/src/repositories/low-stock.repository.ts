import type { DbSession } from "../lib/db.js";
import { Part } from "../models/Part.js";
import { needsReorder, withLedgerSum, withReorderLevel } from "./stock-move.repository.js";
import { ReorderRequest } from "../models/ReorderRequest.js";

export interface LowPartRow {
  _id: string;
  name: string;
  part_no?: string;
  on_hand: number;
  min_stock: number;
  supplier_id?: { toString(): string };
  supplier_ids?: { toString(): string }[];
  price?: { toString(): string };
}

// Parts at or below their reorder level that are not already on order. Out of stock first.
// `min_stock` comes back as the level used: the one typed in, else the suggested one.
export async function listPartsToOrder(): Promise<LowPartRow[]> {
  return Part.aggregate<LowPartRow>([
    { $project: { name: 1, min_stock: 1 } },
    ...withLedgerSum(["name", "min_stock"], "on_hand"),
    ...withReorderLevel("min_stock"),
    needsReorder("$on_hand", "$min_stock"),
    {
      $lookup: {
        from: "reorder_requests",
        localField: "_id",
        foreignField: "sku",
        pipeline: [{ $match: { status: "ordered" } }, { $limit: 1 }],
        as: "ordered",
      },
    },
    { $match: { ordered: { $size: 0 } } },
    {
      $addFields: { out_rank: { $cond: [{ $lte: ["$on_hand", 0] }, 0, 1] } },
    },
    { $sort: { out_rank: 1, name: 1, _id: 1 } },
    { $lookup: { from: "parts", localField: "_id", foreignField: "_id", as: "doc" } },
    { $replaceRoot: { newRoot: { $mergeObjects: [{ $first: "$doc" }, { on_hand: "$on_hand", min_stock: "$min_stock" }] } } },
    { $project: { name: 1, part_no: 1, on_hand: 1, min_stock: 1, supplier_id: 1, supplier_ids: 1, price: 1 } },
  ]);
}

export async function orderOpenReorder(
  sku: string,
  qty: number,
  session?: DbSession,
): Promise<boolean> {
  const res = await ReorderRequest.updateOne(
    { sku, status: "open" },
    { $set: { status: "ordered", qty } },
    { session },
  );
  return res.modifiedCount === 1;
}

export async function hasOrderedReorder(
  sku: string,
  session?: DbSession,
): Promise<boolean> {
  const doc = await ReorderRequest.exists({ sku, status: "ordered" }).session(
    session ?? null,
  );
  return doc !== null;
}

export async function insertOrderedReorder(
  doc: { sku: string; qty: number; requested_by: string },
  session?: DbSession,
): Promise<void> {
  await ReorderRequest.create([{ ...doc, status: "ordered" }], { session });
}
