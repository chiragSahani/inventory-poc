export type LowStockStatus = "to-order" | "ordered";

export interface LowStockItemDto {
  partId: string;
  name: string;
  partNo?: string;
  onHand: number;
  reorderAt: number;
  suggestedQty: number;
  orderedQty?: number;
  orderedAt?: string;
}

export interface LowStockTotals {
  out: number;
  low: number;
  toOrder: number;
  ordered: number;
}

export interface OrderItemInput {
  partId: string;
  qty: number;
}
