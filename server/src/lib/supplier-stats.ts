import type { SupplierStats } from "../types/supplier.types.js";

const DAY_MS = 86_400_000;

export interface OrderFacts {
  stage: string;
  cancelled: boolean;
  orderedAt?: Date;
  expectedOn?: Date;
  receivedAt?: Date;
  /** The order's value with GST. */
  value: number;
}

/** What a vendor's orders say about them: open orders, real lead time, on-time share, and spend this year. */
export function supplierStats(orders: OrderFacts[], now: Date): SupplierStats {
  const live = orders.filter((o) => !o.cancelled && o.stage !== "draft");
  const done = live.filter((o) => o.stage === "received" && o.receivedAt);
  const leads = done.filter((o) => o.orderedAt).map((o) => ((o.receivedAt as Date).getTime() - (o.orderedAt as Date).getTime()) / DAY_MS);
  const dated = done.filter((o) => o.expectedOn);
  const onTime = dated.filter((o) => (o.receivedAt as Date).getTime() < (o.expectedOn as Date).getTime() + DAY_MS);
  const year = now.getUTCFullYear();
  return {
    openOrders: live.filter((o) => o.stage !== "received").length,
    avgLeadDays: leads.length ? Math.round((leads.reduce((a, d) => a + d, 0) / leads.length) * 10) / 10 : null,
    onTimePct: dated.length ? Math.round((onTime.length / dated.length) * 100) : null,
    spendThisYear: Math.round(live.filter((o) => (o.orderedAt ?? now).getUTCFullYear() === year).reduce((a, o) => a + o.value, 0) * 100) / 100,
  };
}
