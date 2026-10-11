import type { InvoiceKind } from "./invoice-draft.types.js";
import type { VoterRole } from "./issue-request.types.js";

export interface DashboardSummary {
  pendingRequests: number;
  oldestPendingAt: string | null;
  lowStock: number;
  outOfStock: number;
  parts: number;
  categories: number;
  labelsToPrint: number;
  newPartsForLabels: number;
}

// One row of the requests list. The first seven fields are what the dashboard has always had; the
// rest are additive.
export interface PendingRequestDto {
  id: string;
  sku: string;
  partName: string;
  mechanic: string;
  /** Stock out: who the parts went to. */
  customer?: { id: string; name: string };
  /** Stock in: the vendor it came from. */
  vendor?: { id: string; name: string };
  /** "receive" is a delivery waiting to be added to stock. */
  kind: "issue" | "receive";
  ref?: string;
  qty: number;
  createdAt: string;
  approvedBy: VoterRole[];
  status: "pending" | "approved" | "declined";
  onHand: number;
  reorderAt: number | null;
  onOrder: boolean;
  requestedById: string;
  /** Who scanned it. Only the owner decides a manager's request. */
  requestedByRole: "store" | "manager" | "admin";
  handledBy?: string;
  handledById?: string;
  handledAt?: string;
  reason?: string;
}

export interface LowStockDto {
  sku: string;
  name: string;
  onHand: number;
  reorderAt: number;
}

export interface MovementDto {
  id: string;
  kind: "issued" | "received";
  sku: string;
  partName: string;
  who: string;
  qty: number;
  at: string;
}

export interface InboxInvoiceDto {
  id: string;
  supplier: string;
  number: string;
  at: string;
  kind: InvoiceKind;
}

export interface UndoResult {
  id: string;
  status: "pending";
  message: string;
}

export interface MyMovementDto {
  id: string;
  kind: "issued" | "received";
  /** An issue that is still waiting for approval: no stock has moved yet. */
  pending: boolean;
  sku: string;
  partName: string;
  who: string;
  qty: number;
  at: string;
}
