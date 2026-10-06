import type { HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { IssueRequest, type IssueRequestDoc } from "../models/IssueRequest.js";
import type {
  RequestInsertDoc,
  RequestScope,
  RequestStatus,
  VoteDoc,
  VoterRole,
} from "../types/issue-request.types.js";

type RequestHydrated = HydratedDocument<IssueRequestDoc>;

export async function insertRequest(
  doc: RequestInsertDoc,
  session?: DbSession,
): Promise<RequestHydrated> {
  const [created] = await IssueRequest.create([doc], { session });
  return created;
}

export async function findRequestById(
  id: string,
  scope: RequestScope,
  session?: DbSession,
): Promise<RequestHydrated | null> {
  const filter =
    scope.requestedBy === null
      ? { _id: id }
      : { _id: id, requested_by: scope.requestedBy };
  return IssueRequest.findOne(filter).session(session ?? null);
}

export async function sumPendingQty(
  sku: string,
  session?: DbSession,
): Promise<number> {
  const [row] = await IssueRequest.aggregate<{ _id: null; qty: number }>([
    { $match: { sku, status: "pending", kind: { $ne: "receive" } } },
    { $group: { _id: null, qty: { $sum: "$qty" } } },
  ]).session(session ?? null);
  return row?.qty ?? 0;
}

export async function pushVoteIfRoleNotVoted(
  id: string,
  vote: VoteDoc,
  session: DbSession,
): Promise<RequestHydrated | null> {
  return IssueRequest.findOneAndUpdate(
    { _id: id, status: "pending", "approvals.role": { $ne: vote.role } },
    { $push: { approvals: { ...vote, decided_at: new Date() } } },
    { new: true, session },
  );
}

export async function pullVote(
  id: string,
  role: VoterRole,
  session: DbSession,
): Promise<void> {
  await IssueRequest.updateOne(
    { _id: id, status: "pending" },
    { $pull: { approvals: { role } } },
    { session },
  );
}

export async function setStatusIfPending(
  id: string,
  status: RequestStatus,
  session: DbSession,
): Promise<void> {
  await IssueRequest.updateOne(
    { _id: id, status: "pending" },
    { $set: { status } },
    { session },
  );
}

export async function listRequests(
  scope: RequestScope,
  status: RequestStatus | undefined,
  page: number,
  limit: number,
  session?: DbSession,
): Promise<{ docs: RequestHydrated[]; total: number }> {
  const filter: Record<string, unknown> = {};
  if (scope.requestedBy !== null) filter.requested_by = scope.requestedBy;
  if (status) filter.status = status;
  const [docs, total] = await Promise.all([
    IssueRequest.find(filter)
      .sort({ created_at: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .session(session ?? null),
    IssueRequest.countDocuments(filter).session(session ?? null),
  ]);
  return { docs, total };
}

export async function transitionRequest(
  id: string,
  from: RequestStatus,
  to: RequestStatus,
  session: DbSession,
): Promise<boolean> {
  const res = await IssueRequest.updateOne(
    { _id: id, status: from },
    { $set: { status: to } },
    { session },
  );
  return res.modifiedCount === 1;
}

export async function reopenRequest(
  id: string,
  from: RequestStatus,
  session: DbSession,
): Promise<boolean> {
  const res = await IssueRequest.updateOne(
    { _id: id, status: from },
    { $set: { status: "pending" } },
    { session },
  );
  return res.modifiedCount === 1;
}

export interface PendingForSkuRow {
  _id: string;
  qty: number;
  mechanic?: string;
}

export async function listPendingForSku(
  sku: string,
): Promise<PendingForSkuRow[]> {
  return IssueRequest.aggregate<PendingForSkuRow>([
    { $match: { sku, status: "pending" } },
    { $sort: { created_at: 1, _id: 1 } },
    {
      $lookup: {
        from: "app_users",
        localField: "requested_by",
        foreignField: "_id",
        as: "user",
      },
    },
    { $project: { qty: 1, mechanic: { $first: "$user.name" } } },
  ]);
}
