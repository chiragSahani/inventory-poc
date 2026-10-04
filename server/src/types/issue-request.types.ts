export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled";
export type VoterRole = "manager" | "admin";

export interface RequestScope {
  requestedBy: string | null;
}

export interface CreateIssueRequestInput {
  sku: string;
  qty: number;
  machine?: string;
  issuedTo?: string;
  reason?: string;
  via: string;
  requestedBy: string;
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
  issuedTo?: string;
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
  issued_to?: string;
  reason?: string;
  via: string;
  status: RequestStatus;
  unusual: boolean;
  auto_reason: string | null;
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
