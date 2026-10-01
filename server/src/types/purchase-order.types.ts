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
}

export interface PurchaseOrderDto {
  id: string;
  supplierId: string;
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
  createdAt: string;
}

export interface CreatePurchaseOrderInput {
  supplierId: string;
  lines: PoLine[];
  createdBy: string;
}

export interface PoInsertDoc {
  _id: string;
  supplier_id: string;
  lines: PoLine[];
  summary: string;
  created_by: string;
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
}
