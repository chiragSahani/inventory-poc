export type ReorderStatus = "open" | "ordered" | "dismissed" | "received";

export interface ReorderDto {
  id: string;
  sku: string;
  partName: string;
  qty: number;
  note?: string;
  status: ReorderStatus;
  requestedBy: string;
  requestedByName: string;
  onHand: number;
  reorderAt: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateReorderInput {
  sku: string;
  qty?: number;
  note?: string;
  userId: string;
}
