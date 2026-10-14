import type { AuthUser } from "./auth.types.js";

export type PoStage = "draft" | "ordered" | "transit" | "received";
export type PoAction =
  "approve" | "hold" | "confirm" | "dispatch" | "cant-supply";

export interface PoScope {
  supplierId: string | null;
}

export interface PoLine {
  sku: string;
  qty: number;
  rate?: number;
  gstRate?: 0 | 5 | 12 | 18 | 28;
}

export type PoStatus = "draft" | "sent" | "partly" | "received" | "cancelled";

export interface PoLineView extends PoLine {
  name: string;
  receivedQty: number;
}

export interface PoTotals {
  subtotal: number;
  gst: number;
  total: number;
}

/** What the screens get: the order plus names, what has been received, a status and the money. */
export interface PurchaseOrderViewDto extends Omit<PurchaseOrderDto, "lines"> {
  supplierName: string;
  lines: PoLineView[];
  status: PoStatus;
  overdue: boolean;
  totals: PoTotals;
}

export interface PurchaseOrderDto {
  id: string;
  supplierId: string | null;
  lines: PoLine[];
  summary: string;
  stage: PoStage;
  held: boolean;
  cantSupply: boolean;
  createdBy: string;
  approvedBy?: string;
  orderedAt?: string;
  confirmedAt?: string;
  dispatchedAt?: string;
  expectedOn?: string;
  receivedAt?: string;
  cancelledAt?: string;
  notes?: string;
  createdAt: string;
}

export interface CreatePurchaseOrderInput {
  supplierId: string;
  lines: PoLine[];
  expectedOn?: string;
  notes?: string;
  createdBy: string;
}

export interface PoInsertDoc {
  _id: string;
  supplier_id?: string;
  lines: { sku: string; qty: number; rate?: number; gst_rate?: number }[];
  summary: string;
  created_by: string;
  expected_on?: Date;
  notes?: string;
}

export interface PoCondition {
  stage?: PoStage | { $in: PoStage[] };
  held?: boolean;
  cant_supply?: boolean | { $ne: boolean };
  confirmed_at?: null;
}

export interface PoSetDoc {
  stage?: PoStage;
  held?: boolean;
  cant_supply?: boolean;
  approved_by?: string;
  ordered_at?: Date;
  confirmed_at?: Date;
  dispatched_at?: Date;
  expected_on?: Date;
  cancelled_at?: Date;
  received_at?: Date;
}

export interface PoActionInput {
  id: string;
  action: PoAction;
  user: AuthUser;
  expectedOn?: string;
}

export interface PoActionResult {
  purchaseOrder: PurchaseOrderDto;
  changed: boolean;
  message: string;
}

export interface ListPurchaseOrdersQuery {
  page: number;
  limit: number;
  stage?: PoStage;
  status?: PoStatus | "overdue";
  supplierId?: string;
  q?: string;
}
