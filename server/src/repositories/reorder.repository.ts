import { isObjectIdOrHexString, Types, type HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { ReorderRequest, type ReorderDoc } from "../models/ReorderRequest.js";
import type { ReorderStatus } from "../types/reorder.types.js";

export interface ReorderRow {
  _id: Types.ObjectId;
  sku: string;
  qty: number;
  note?: string;
  status: ReorderStatus;
  requested_by: Types.ObjectId;
  created_at: Date;
  updated_at: Date;
  part_name?: string;
  part_no?: string;
  min_stock?: number;
  requester?: string;
  on_hand: number;
}

const first = (field: string): { $first: string } => ({ $first: field });

// Reorder requests with the part's name and level, who asked, and what is on hand now.
export async function listReorders(
  match: Record<string, unknown>,
): Promise<ReorderRow[]> {
  return ReorderRequest.aggregate<ReorderRow>([
    { $match: match },
    { $sort: { created_at: -1, _id: -1 } },
    {
      $lookup: {
        from: "parts",
        localField: "sku",
        foreignField: "_id",
        as: "part",
      },
    },
    {
      $lookup: {
        from: "app_users",
        localField: "requested_by",
        foreignField: "_id",
        as: "user",
      },
    },
    {
      $lookup: {
        from: "stock_moves",
        localField: "sku",
        foreignField: "sku",
        pipeline: [{ $group: { _id: null, total: { $sum: "$qty" } } }],
        as: "ledger",
      },
    },
    {
      $project: {
        sku: 1,
        qty: 1,
        note: 1,
        status: 1,
        requested_by: 1,
        created_at: 1,
        updated_at: 1,
        part_name: first("$part.name"),
        part_no: first("$part.part_no"),
        min_stock: first("$part.min_stock"),
        requester: first("$user.name"),
        on_hand: { $ifNull: [first("$ledger.total"), 0] },
      },
    },
  ]);
}

export async function findOpenReorder(
  sku: string,
): Promise<HydratedDocument<ReorderDoc> | null> {
  return ReorderRequest.findOne({ sku, status: "open" });
}

export async function insertReorder(doc: {
  sku: string;
  qty: number;
  note?: string;
  requested_by: string;
}): Promise<HydratedDocument<ReorderDoc>> {
  return ReorderRequest.create(doc);
}

export async function findReorderStatus(
  id: string,
): Promise<ReorderStatus | null> {
  if (!isObjectIdOrHexString(id)) return null;
  const doc = await ReorderRequest.findById(id).select("status");
  return doc?.status ?? null;
}

export async function transitionReorder(
  id: string,
  from: ReorderStatus[],
  to: ReorderStatus,
): Promise<boolean> {
  const res = await ReorderRequest.updateOne(
    { _id: id, status: { $in: from } },
    { $set: { status: to } },
  );
  return res.modifiedCount === 1;
}

// A receive for the part closes any request still waiting on it.
export async function markReordersReceived(
  sku: string,
  session?: DbSession,
): Promise<void> {
  await ReorderRequest.updateMany(
    { sku, status: { $in: ["open", "ordered"] } },
    { $set: { status: "received" } },
    { session },
  );
}
