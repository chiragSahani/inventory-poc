export type LowStockStatus = "to-order" | "ordered";

export interface LowStockItemDto {
  partId: string;
  name: string;
  partNo?: string;
  onHand: number;
  reorderAt: number;
  suggestedQty: number;
  /** The preferred vendor, when the part has one, and its last cost. */
  supplierId?: string;
  supplierName?: string;
  price?: number;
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
