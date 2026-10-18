import type { Department } from "../lib/departments.js";

export type MoveType =
  "opening" | "receive" | "issue" | "return" | "adjust" | "reversal" | "count" | "transfer";
export type ManualMoveType = "opening" | "receive" | "return" | "adjust";

export interface StockMoveDto {
  id: string;
  sku: string;
  qty: number;
  type: MoveType;
  ref?: string;
  unitCost?: number;
  byUser?: string;
  /** The person's name, on the movement log. */
  byName?: string;
  /** On hand before and after this movement, on the movement log. */
  before?: number;
  after?: number;
  createdAt: string;
}

export interface RecordMoveInput {
  sku: string;
  type: ManualMoveType;
  qty: number;
  ref?: string;
  byUser: string;
}

export interface RecordedMoveDto extends StockMoveDto {
  onHand: number;
}

export interface MoveInsertDoc {
  sku: string;
  qty: number;
  type: MoveType;
  ref?: string;
  by_user?: string;
  reverses?: string;
  department?: Department;
  supplier_id?: string;
  unit_cost?: string;
  created_at?: Date;
}
