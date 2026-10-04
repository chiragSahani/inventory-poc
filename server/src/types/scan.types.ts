export interface ScanPartDto {
  sku: string;
  name: string;
  rack: string | null;
  category: string | null;
  onHand: number;
  reorderAt: number | null;
  pendingRequests: { id: string; mechanic: string; qty: number }[];
}

export interface MechanicDto {
  id: string;
  name: string;
}

export interface UndoMoveResult {
  id: string;
  sku: string;
  onHand: number;
  message: string;
}
