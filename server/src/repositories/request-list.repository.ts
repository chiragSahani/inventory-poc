import type { PipelineStage, Types } from "mongoose";

import { IssueRequest } from "../models/IssueRequest.js";
import type { RequestStatus, VoterRole } from "../types/issue-request.types.js";
import { escapeRegex } from "../util/regex.util.js";

export type TabStatus = "pending" | "approved" | "declined" | "all";
export type RequestSort = "oldest" | "newest" | "mechanic" | "part";

export interface RequestQuery {
  status: TabStatus;
  q?: string;
  mechanic?: string;
  sort: RequestSort;
  page: number;
  limit: number;
}

export interface RequestListRow {
  _id: string;
  sku: string;
  qty: number;
  status: RequestStatus;
  created_at: Date;
  reason?: string;
  part_name?: string;
  min_stock?: number;
  kind?: "issue" | "receive";
  ref?: string;
  mechanic_name: string;
  requested_by: Types.ObjectId;
  on_hand: number;
  on_order: boolean;
  approved_roles: VoterRole[];
  handled_at?: Date;
  handled_by_id?: Types.ObjectId;
  handled_by?: string;
  decline_reason?: string;
}

const first = (field: string): { $first: string } => ({ $first: field });

// "declined" is stored as "rejected". Cancelled requests are never listed.
const STATUSES: Record<TabStatus, RequestStatus[]> = {
  pending: ["pending"],
  approved: ["approved"],
  declined: ["rejected"],
  all: ["pending", "approved", "rejected"],
};

const SORTS: Record<RequestSort, Record<string, 1 | -1>> = {
  oldest: { created_at: 1, _id: 1 },
  newest: { created_at: -1, _id: -1 },
  mechanic: { mechanic_key: 1, created_at: 1, _id: 1 },
  part: { part_key: 1, created_at: 1, _id: 1 },
};

// Names come from the part and the person who asked. A request made at the counter carries the
// mechanic's name; one from WhatsApp is made by the mechanic's own user.
const named = (statuses: RequestStatus[]): PipelineStage[] => [
  { $match: { status: { $in: statuses } } },
  { $lookup: { from: "parts", localField: "sku", foreignField: "_id", as: "part" } },
  { $lookup: { from: "app_users", localField: "requested_by", foreignField: "_id", as: "user" } },
  {
    $addFields: {
      part_name: first("$part.name"),
      min_stock: first("$part.min_stock"),
      mechanic_name: { $ifNull: ["$requested_by_name", { $ifNull: [first("$user.name"), "Unknown"] }] },
    },
  },
];

function narrow(q: RequestQuery): PipelineStage[] {
  const stages: PipelineStage[] = [];
  if (q.q) {
    const re = { $regex: escapeRegex(q.q), $options: "i" };
    stages.push({ $match: { $or: [{ part_name: re }, { sku: re }, { mechanic_name: re }] } });
  }
  if (q.mechanic) stages.push({ $match: { mechanic_name: q.mechanic } });
  return stages;
}

const details: PipelineStage.FacetPipelineStage[] = [
  { $lookup: { from: "stock_moves", localField: "sku", foreignField: "sku", pipeline: [{ $group: { _id: null, total: { $sum: "$qty" } } }], as: "ledger" } },
  { $lookup: { from: "reorder_requests", localField: "sku", foreignField: "sku", pipeline: [{ $match: { status: "ordered" } }, { $limit: 1 }], as: "ordered" } },
  { $addFields: { last_vote: { $last: "$approvals" } } },
  { $lookup: { from: "app_users", localField: "last_vote.user_id", foreignField: "_id", as: "handler" } },
  {
    $project: {
      sku: 1,
      qty: 1,
      status: 1,
      created_at: 1,
      reason: 1,
      part_name: 1,
      min_stock: 1,
      mechanic_name: 1,
      kind: { $ifNull: ["$kind", "issue"] },
      ref: 1,
      requested_by: 1,
      on_hand: { $ifNull: [first("$ledger.total"), 0] },
      on_order: { $gt: [{ $size: "$ordered" }, 0] },
      approved_roles: {
        $map: { input: { $filter: { input: "$approvals", cond: { $eq: ["$$this.ok", true] } } }, in: "$$this.role" },
      },
      handled_at: { $cond: [{ $eq: ["$status", "pending"] }, "$$REMOVE", "$last_vote.decided_at"] },
      handled_by_id: { $cond: [{ $eq: ["$status", "pending"] }, "$$REMOVE", "$last_vote.user_id"] },
      handled_by: { $cond: [{ $eq: ["$status", "pending"] }, "$$REMOVE", first("$handler.name")] },
      decline_reason: {
        $first: { $map: { input: { $filter: { input: "$approvals", cond: { $eq: ["$$this.ok", false] } } }, in: "$$this.reason" } },
      },
    },
  },
];

export async function listRequestRows(q: RequestQuery): Promise<{ rows: RequestListRow[]; total: number }> {
  const [out] = await IssueRequest.aggregate<{ rows: RequestListRow[]; count: { n: number }[] }>([
    ...named(STATUSES[q.status]),
    ...narrow(q),
    { $addFields: { part_key: { $toLower: { $ifNull: ["$part_name", "$sku"] } }, mechanic_key: { $toLower: "$mechanic_name" } } },
    { $sort: SORTS[q.sort] },
    {
      $facet: {
        rows: [{ $skip: (q.page - 1) * q.limit }, { $limit: q.limit }, ...details],
        count: [{ $count: "n" }],
      },
    },
  ]);
  return { rows: out?.rows ?? [], total: out?.count[0]?.n ?? 0 };
}

export async function requestTotals(): Promise<Record<TabStatus, number>> {
  const rows = await IssueRequest.aggregate<{ _id: RequestStatus; n: number }>([
    { $match: { status: { $in: STATUSES.all } } },
    { $group: { _id: "$status", n: { $sum: 1 } } },
  ]);
  const by = (s: RequestStatus): number => rows.find((r) => r._id === s)?.n ?? 0;
  const [pending, approved, declined] = [by("pending"), by("approved"), by("rejected")];
  return { pending, approved, declined, all: pending + approved + declined };
}

// Names a person can pick in the "mechanic" filter for the current tab.
export async function requestMechanics(status: TabStatus): Promise<string[]> {
  const rows = await IssueRequest.aggregate<{ _id: string }>([
    ...named(STATUSES[status]),
    { $group: { _id: "$mechanic_name" } },
    { $sort: { _id: 1 } },
  ]);
  return rows.map((r) => r._id);
}
