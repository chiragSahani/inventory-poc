import { Types } from "mongoose";

import { InvoiceDraft } from "../models/InvoiceDraft.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import type { InvoiceKind } from "../types/invoice-draft.types.js";
import type { VoterRole } from "../types/issue-request.types.js";

const first = (field: string): { $first: string } => ({ $first: field });
const countOf = (field: string): { $ifNull: [{ $first: string }, number] } => ({
  $ifNull: [{ $first: field }, 0],
});

export async function pendingStats(): Promise<{
  count: number;
  oldest: Date | null;
}> {
  const [row] = await IssueRequest.aggregate<{ count: number; oldest: Date }>([
    { $match: { status: "pending" } },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        oldest: { $min: "$created_at" },
      },
    },
  ]);
  return { count: row?.count ?? 0, oldest: row?.oldest ?? null };
}

export interface PartCounts {
  parts: number;
  categories: number;
  unprinted: number;
  fresh: number;
}

export async function partCounts(since: Date): Promise<PartCounts> {
  const [row] = await Part.aggregate<{
    parts: number;
    categories: number;
    unprinted: number;
    fresh: number;
  }>([
    {
      $facet: {
        parts: [{ $count: "n" }],
        categories: [
          { $match: { category: { $type: "string", $ne: "" } } },
          { $group: { _id: "$category" } },
          { $count: "n" },
        ],
        unprinted: [{ $match: { printed_at: null } }, { $count: "n" }],
        fresh: [
          { $match: { printed_at: null, created_at: { $gte: since } } },
          { $count: "n" },
        ],
      },
    },
    {
      $project: {
        parts: countOf("$parts.n"),
        categories: countOf("$categories.n"),
        unprinted: countOf("$unprinted.n"),
        fresh: countOf("$fresh.n"),
      },
    },
  ]);
  return row ?? { parts: 0, categories: 0, unprinted: 0, fresh: 0 };
}

export interface LowStockRow {
  _id: string;
  name: string;
  on_hand: number;
  min_stock: number;
}

export interface LowStockReport {
  low: number;
  out: number;
  items: LowStockRow[];
}

// On hand is the ledger sum. Out of stock (<= 0) sorts first, then the lowest on_hand / min_stock.
export async function lowStockReport(limit: number): Promise<LowStockReport> {
  const [row] = await Part.aggregate<{
    counts: { low: number; out: number }[];
    items: LowStockRow[];
  }>([
    { $match: { min_stock: { $type: "number" } } },
    {
      $lookup: {
        from: "stock_moves",
        localField: "_id",
        foreignField: "sku",
        pipeline: [{ $group: { _id: null, total: { $sum: "$qty" } } }],
        as: "ledger",
      },
    },
    { $addFields: { on_hand: { $ifNull: [first("$ledger.total"), 0] } } },
    { $match: { $expr: { $lte: ["$on_hand", "$min_stock"] } } },
    {
      $facet: {
        counts: [
          {
            $group: {
              _id: null,
              low: { $sum: 1 },
              out: { $sum: { $cond: [{ $lte: ["$on_hand", 0] }, 1, 0] } },
            },
          },
        ],
        items: [
          {
            $addFields: {
              out_rank: { $cond: [{ $lte: ["$on_hand", 0] }, 0, 1] },
              ratio: {
                $cond: [
                  { $gt: ["$min_stock", 0] },
                  { $divide: ["$on_hand", "$min_stock"] },
                  0,
                ],
              },
            },
          },
          { $sort: { out_rank: 1, ratio: 1, _id: 1 } },
          { $limit: limit },
          { $project: { name: 1, on_hand: 1, min_stock: 1 } },
        ],
      },
    },
  ]);
  return {
    low: row?.counts[0]?.low ?? 0,
    out: row?.counts[0]?.out ?? 0,
    items: row?.items ?? [],
  };
}

export interface PendingRequestRow {
  _id: string;
  sku: string;
  qty: number;
  created_at: Date;
  part_name?: string;
  mechanic?: string;
  approved_roles: VoterRole[];
}

export async function listPendingRequests(
  limit: number,
): Promise<PendingRequestRow[]> {
  return IssueRequest.aggregate<PendingRequestRow>([
    { $match: { status: "pending" } },
    { $sort: { created_at: 1, _id: 1 } },
    { $limit: limit },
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
      $project: {
        sku: 1,
        qty: 1,
        created_at: 1,
        part_name: first("$part.name"),
        mechanic: first("$user.name"),
        approved_roles: {
          $map: {
            input: {
              $filter: {
                input: "$approvals",
                cond: { $eq: ["$$this.ok", true] },
              },
            },
            in: "$$this.role",
          },
        },
      },
    },
  ]);
}

export interface MovementRow {
  _id: Types.ObjectId;
  sku: string;
  qty: number;
  type: "issue" | "receive";
  created_at: Date;
  part_name?: string;
  user_name?: string;
}

export async function listRecentMovements(
  limit: number,
): Promise<MovementRow[]> {
  return StockMove.aggregate<MovementRow>([
    { $match: { type: { $in: ["issue", "receive"] } } },
    { $sort: { created_at: -1, _id: -1 } },
    { $limit: limit },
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
        localField: "by_user",
        foreignField: "_id",
        as: "user",
      },
    },
    {
      $project: {
        sku: 1,
        qty: 1,
        type: 1,
        created_at: 1,
        part_name: first("$part.name"),
        user_name: first("$user.name"),
      },
    },
  ]);
}

export interface InboxRow {
  _id: Types.ObjectId;
  supplier_name: string;
  invoice_no: string;
  created_at: Date;
  kind: InvoiceKind;
}

export async function listInbox(
  unreadOnly: boolean,
  limit: number,
): Promise<{ rows: InboxRow[]; total: number }> {
  const filter = unreadOnly
    ? { status: "staged", read_at: null }
    : { status: { $ne: "rejected" } };
  const [rows, total] = await Promise.all([
    InvoiceDraft.find(filter)
      .sort({ created_at: -1, _id: -1 })
      .limit(limit)
      .select("supplier_name invoice_no created_at kind")
      .lean<InboxRow[]>(),
    InvoiceDraft.countDocuments(filter),
  ]);
  return { rows, total };
}

export interface MyReceiveRow {
  _id: Types.ObjectId;
  sku: string;
  qty: number;
  created_at: Date;
  part_name?: string;
}

// Receives the person recorded since `since`, leaving out any that were undone.
export async function listMyReceives(
  userId: string,
  since: Date,
  limit: number,
): Promise<MyReceiveRow[]> {
  return StockMove.aggregate<MyReceiveRow>([
    {
      $match: {
        type: "receive",
        by_user: new Types.ObjectId(userId),
        created_at: { $gte: since },
      },
    },
    {
      $lookup: {
        from: "stock_moves",
        localField: "_id",
        foreignField: "reverses",
        as: "undone",
      },
    },
    { $match: { undone: { $size: 0 } } },
    { $sort: { created_at: -1, _id: -1 } },
    { $limit: limit },
    {
      $lookup: {
        from: "parts",
        localField: "sku",
        foreignField: "_id",
        as: "part",
      },
    },
    { $project: { sku: 1, qty: 1, created_at: 1, part_name: first("$part.name") } },
  ]);
}

export interface MyIssueRow {
  _id: string;
  sku: string;
  qty: number;
  status: "pending" | "approved";
  created_at: Date;
  requested_by_name?: string;
  machine?: string;
  part_name?: string;
}

// Issue requests the person made since `since`: waiting or approved. Cancelled and rejected ones are left out.
export async function listMyIssues(
  userId: string,
  since: Date,
  limit: number,
): Promise<MyIssueRow[]> {
  return IssueRequest.aggregate<MyIssueRow>([
    {
      $match: {
        requested_by: new Types.ObjectId(userId),
        created_at: { $gte: since },
        status: { $in: ["pending", "approved"] },
      },
    },
    { $sort: { created_at: -1, _id: -1 } },
    { $limit: limit },
    {
      $lookup: {
        from: "parts",
        localField: "sku",
        foreignField: "_id",
        as: "part",
      },
    },
    {
      $project: {
        sku: 1,
        qty: 1,
        status: 1,
        created_at: 1,
        requested_by_name: 1,
        machine: 1,
        part_name: first("$part.name"),
      },
    },
  ]);
}
