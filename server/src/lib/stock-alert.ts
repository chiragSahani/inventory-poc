export type StockLevel = "out" | "low" | "ok";

export interface StockAlertItem {
  sku: string;
  name: string;
  onHand: number;
  level: "out" | "low";
}

// Same rule as the Low stock list (needsReorder): at or under the reorder level, which must be set, or empty.
export function stockLevel(onHand: number, reorderLevel: number): StockLevel {
  if (onHand <= 0) return "out";
  return reorderLevel > 0 && onHand <= reorderLevel ? "low" : "ok";
}

// An alert only when a part gets worse, so every scan of a part that is already low stays quiet.
export function stockAlert(before: StockLevel, after: StockLevel): "out" | "low" | null {
  if (after === "out" && before !== "out") return "out";
  if (after === "low" && before === "ok") return "low";
  return null;
}
