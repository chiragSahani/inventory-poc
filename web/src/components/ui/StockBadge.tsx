import type { ReactElement } from "react";
import { Badge } from "./Badge";

export type StockLevel = "out" | "low" | "ok";

export function stockLevel(onHand: number, reorderAt: number): StockLevel {
  if (onHand <= 0) return "out";
  return onHand <= reorderAt ? "low" : "ok";
}

export function StockBadge({ onHand, reorderAt }: { onHand: number; reorderAt: number }): ReactElement {
  const level = stockLevel(onHand, reorderAt);
  if (level === "out") return <Badge tone="danger" icon="alert">Out of stock</Badge>;
  if (level === "low") return <Badge tone="warning" icon="alert">Low</Badge>;
  return <Badge tone="success" icon="check">In stock</Badge>;
}
