export type MoveType =
  "opening" | "receive" | "issue" | "return" | "adjust" | "reversal";
export type ManualMoveType = "opening" | "receive" | "return" | "adjust";

export interface StockMoveDto {
  id: string;
  sku: string;
  qty: number;
  type: MoveType;
  ref?: string;
  unitCost?: number;
  byUser?: string;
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
  unit_cost?: string;
  created_at?: Date;
}
