import type { PipelineStage, Types } from "mongoose";

import { AppUser } from "../models/AppUser.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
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
  customer_id?: Types.ObjectId;
  customer_name?: string;
  supplier_id?: Types.ObjectId;
  vendor_name?: string;
  requested_by: Types.ObjectId;
  requested_by_role: "store" | "manager" | "admin";
  on_hand: number;
  on_order: boolean;
  approved_roles: VoterRole[];
  handled_at?: Date;
  handled_by_id?: Types.ObjectId;
  handled_by?: string;
  decline_reason?: string;
}

const UNKNOWN = "Unknown";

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
const joins: PipelineStage[] = [
  { $lookup: { from: "parts", localField: "sku", foreignField: "_id", as: "part" } },
  { $lookup: { from: "app_users", localField: "requested_by", foreignField: "_id", as: "user" } },
  {
    $addFields: {
      part_name: first("$part.name"),
      min_stock: first("$part.min_stock"),
      mechanic_name: { $ifNull: ["$requested_by_name", { $ifNull: [first("$user.name"), UNKNOWN] }] },
    },
  },
];

const named = (statuses: RequestStatus[]): PipelineStage[] => [{ $match: { status: { $in: statuses } } }, ...joins];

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
  { $lookup: { from: "customers", localField: "customer_id", foreignField: "_id", as: "customer" } },
  { $lookup: { from: "suppliers", localField: "supplier_id", foreignField: "_id", as: "vendor" } },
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
      customer_id: 1,
      customer_name: first("$customer.name"),
      supplier_id: 1,
      vendor_name: first("$vendor.name"),
      kind: { $ifNull: ["$kind", "issue"] },
      ref: 1,
      requested_by: 1,
      requested_by_role: { $ifNull: ["$requested_by_role", "store"] },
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

// The search and mechanic filter read names from the part and the user. Looking those up first, in the small
// parts and users collections, lets the request match use its own fields; null when the answer depends on
// the "Unknown" fallback name, which only the full join can tell.
async function nameFilter(q: RequestQuery): Promise<Record<string, unknown>[] | null> {
  const and: Record<string, unknown>[] = [];
  if (q.q) {
    const re = new RegExp(escapeRegex(q.q), "i");
    if (re.test(UNKNOWN)) return null;
    const [parts, users] = await Promise.all([
      Part.find({ name: re }, { _id: 1 }).lean<{ _id: string }[]>(),
      AppUser.find({ name: re }, { _id: 1 }).lean<{ _id: Types.ObjectId }[]>(),
    ]);
    and.push({
      $or: [
        { sku: re },
        { sku: { $in: parts.map((p) => p._id) } },
        { requested_by_name: re },
        { requested_by_name: null, requested_by: { $in: users.map((u) => u._id) } },
      ],
    });
  }
  if (q.mechanic) {
    if (q.mechanic === UNKNOWN) return null;
    const users = await AppUser.find({ name: q.mechanic }, { _id: 1 }).lean<{ _id: Types.ObjectId }[]>();
    and.push({
      $or: [{ requested_by_name: q.mechanic }, { requested_by_name: null, requested_by: { $in: users.map((u) => u._id) } }],
    });
  }
  return and;
}

// Sorting by time needs nothing from the joined parts and users, so the page is cut first and only its rows
// are joined.
async function listByTime(q: RequestQuery, names: Record<string, unknown>[]): Promise<{ rows: RequestListRow[]; total: number }> {
  const match = { status: { $in: STATUSES[q.status] }, ...(names.length > 0 ? { $and: names } : {}) };
  const [rows, total] = await Promise.all([
    IssueRequest.aggregate<RequestListRow>([
      { $match: match },
      { $sort: SORTS[q.sort] },
      { $skip: (q.page - 1) * q.limit },
      { $limit: q.limit },
      ...joins,
      ...details,
    ]),
    IssueRequest.countDocuments(match),
  ]);
  return { rows, total };
}

export async function listRequestRows(q: RequestQuery): Promise<{ rows: RequestListRow[]; total: number }> {
  if (q.sort === "oldest" || q.sort === "newest") {
    const names = await nameFilter(q);
    if (names) return listByTime(q, names);
  }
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
    { $match: { status: { $in: STATUSES[status] } } },
    { $group: { _id: { name: "$requested_by_name", user: "$requested_by" } } },
    { $lookup: { from: "app_users", localField: "_id.user", foreignField: "_id", as: "user" } },
    { $group: { _id: { $ifNull: ["$_id.name", { $ifNull: [first("$user.name"), UNKNOWN] }] } } },
    { $sort: { _id: 1 } },
  ]);
  return rows.map((r) => r._id);
}
