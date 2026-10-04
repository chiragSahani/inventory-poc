export interface ScanPartDto {
  sku: string;
  name: string;
  rack: string | null;
  category: string | null;
  onHand: number;
  reorderAt: number | null;
  /** bulk: a small part counted by hand. serial: a big part with a label on each piece. */
  tracking: "bulk" | "serial";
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
