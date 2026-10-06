export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled";
export type RequestChannel = "counter" | "whatsapp";
export type VoterRole = "manager" | "admin";
export type RequestKind = "issue" | "receive";

export interface RequestScope {
  requestedBy: string | null;
}

export interface CreateIssueRequestInput {
  sku: string;
  qty: number;
  machine?: string;
  requestedByName?: string;
  channel?: RequestChannel;
  reason?: string;
  via: string;
  requestedBy: string;
  /** "receive" is stock coming in. It always waits for approval. */
  kind?: RequestKind;
  /** The purchase order a receipt counts against. */
  ref?: string;
}

export interface DecideIssueRequestInput {
  id: string;
  role: VoterRole;
  approve: boolean;
  via: string;
  userId: string;
  reason?: string;
}

export interface CreateIssueRequestResult {
  id: string;
  status: RequestStatus;
  partName: string;
  stock: number;
  usualWeek: number;
  unusual: boolean;
  message: string;
}

export type DecisionOutcome =
  | "waiting"
  | "approved"
  | "rejected"
  | "already_voted"
  | "already_decided"
  | "held_back";

export interface DecideIssueRequestResult {
  id: string;
  status: RequestStatus;
  outcome: DecisionOutcome;
  message: string;
}

export interface ApprovalDto {
  role: VoterRole;
  approve: boolean;
  via?: string;
  userId?: string;
  decidedAt: string;
}

export interface IssueRequestDto {
  id: string;
  sku: string;
  qty: number;
  requestedBy: string;
  machine?: string;
  requestedByName?: string;
  channel: RequestChannel;
  kind: RequestKind;
  ref?: string;
  reason?: string;
  via?: string;
  status: RequestStatus;
  unusual: boolean;
  autoReason?: string;
  approvals: ApprovalDto[];
  createdAt: string;
}

export interface RequestInsertDoc {
  _id: string;
  sku: string;
  qty: number;
  requested_by: string;
  machine?: string;
  requested_by_name?: string;
  channel: RequestChannel;
  reason?: string;
  via: string;
  status: RequestStatus;
  unusual: boolean;
  auto_reason: string | null;
  kind?: RequestKind;
  ref?: string;
}

export interface VoteDoc {
  role: VoterRole;
  ok: boolean;
  via: string;
  user_id: string;
  reason?: string;
}

export interface AutoApproveRule {
  on: boolean;
  limit: number;
}

export interface ListIssueRequestsQuery {
  page: number;
  limit: number;
  status?: RequestStatus;
}
