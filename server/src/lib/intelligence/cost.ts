import type { Move } from "./types.js";

// Weighted average cost. Only a receipt with a price moves the average; returns and adjustments come in at the
// current average, and issues leave it alone. With no priced receipt the part's own price stands in.
export function weightedAverageCost(moves: Move[], fallback: number | null = null): number | null {
  const ordered = [...moves].sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
  let qty = 0;
  let avg: number | null = null;
  for (const m of ordered) {
    const priced = (m.type === "receive" || m.type === "opening") && m.qty > 0 && m.unit_cost != null && m.unit_cost > 0;
    if (priced) {
      const cost = m.unit_cost as number;
      avg = avg === null || qty <= 0 ? cost : (qty * avg + m.qty * cost) / (qty + m.qty);
    }
    qty = Math.max(0, qty + m.qty);
  }
  return avg ?? fallback;
}
