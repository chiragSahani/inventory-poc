import type { HydratedDocument } from "mongoose";

import type { IssueRequestDoc } from "../models/IssueRequest.js";
import type {
  ApprovalDto,
  IssueRequestDto,
} from "../types/issue-request.types.js";

type ApprovalObj = IssueRequestDoc["approvals"][number];

function toApprovalDto(a: ApprovalObj): ApprovalDto {
  const dto: ApprovalDto = {
    role: a.role,
    approve: a.ok,
    decidedAt: a.decided_at.toISOString(),
  };
  if (a.via != null) dto.via = a.via;
  if (a.user_id != null) dto.userId = a.user_id.toString();
  return dto;
}

export function toIssueRequestDto(
  doc: HydratedDocument<IssueRequestDoc>,
): IssueRequestDto {
  const obj = doc.toObject();
  const dto: IssueRequestDto = {
    id: String(obj._id),
    sku: obj.sku,
    qty: obj.qty,
    requestedBy: obj.requested_by.toString(),
    status: obj.status,
    unusual: obj.unusual,
    channel: obj.channel ?? "counter",
    kind: obj.kind ?? "issue",
    approvals: obj.approvals.map(toApprovalDto),
    createdAt: obj.created_at.toISOString(),
  };
  if (obj.machine != null) dto.machine = obj.machine;
  if (obj.requested_by_name != null) dto.requestedByName = obj.requested_by_name;
  if (obj.ref != null) dto.ref = obj.ref;
  if (obj.reason != null) dto.reason = obj.reason;
  if (obj.via != null) dto.via = obj.via;
  if (obj.auto_reason != null) dto.autoReason = obj.auto_reason;
  return dto;
}
