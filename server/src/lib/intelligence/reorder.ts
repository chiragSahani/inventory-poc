import type { Abc } from "./types.js";

// z for the service level: A parts 95%, B 90%, C 80%.
export const SERVICE_Z: Record<Abc, number> = { A: 1.65, B: 1.28, C: 0.84 };

export const safetyStock = (abc: Abc, stdDaily: number, leadDays: number): number =>
  Math.ceil(SERVICE_Z[abc] * stdDaily * Math.sqrt(leadDays));

export const reorderPoint = (avgDaily: number, leadDays: number, safety: number): number =>
  Math.ceil(avgDaily * leadDays + safety);

export const daysOfCover = (onHand: number, avgDaily: number): number | null =>
  avgDaily > 0 ? onHand / avgDaily : null;

interface OrderInput {
  reorderPoint: number;
  avgDaily: number;
  onHand: number;
  onOrder: number;
  moq?: number;
  packSize?: number;
}

const roundUpTo = (n: number, step: number): number => Math.ceil(n / step) * step;

// Enough to bring stock and what is on order back up to twice the reorder point, never less than the supplier's
// minimum, in whole packs. Nothing when stock and orders already cover the reorder point, or when the part isn't used.
export function suggestedOrderQty(i: OrderInput): number {
  if (i.avgDaily <= 0 || i.onHand + i.onOrder > i.reorderPoint) return 0;
  const raw = Math.max(i.reorderPoint * 2 - i.onHand - i.onOrder, i.moq ?? 1, 1);
  return roundUpTo(raw, Math.max(1, i.packSize ?? 1));
}
