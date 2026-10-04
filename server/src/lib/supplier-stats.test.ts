import { describe, expect, it } from "vitest";

import { supplierStats, type OrderFacts } from "./supplier-stats.js";

const d = (s: string): Date => new Date(`${s}T00:00:00Z`);
const order = (o: Partial<OrderFacts>): OrderFacts => ({ stage: "received", cancelled: false, value: 100, ...o });

describe("supplierStats", () => {
  it("should average real lead time, count on-time deliveries and add this year's spend", () => {
    const stats = supplierStats(
      [
        order({ orderedAt: d("2026-03-01"), expectedOn: d("2026-03-08"), receivedAt: d("2026-03-06") }),
        order({ orderedAt: d("2026-04-01"), expectedOn: d("2026-04-05"), receivedAt: d("2026-04-11"), value: 300 }),
        order({ stage: "ordered", orderedAt: d("2026-09-01"), value: 50 }),
        order({ stage: "draft", value: 999 }),
        order({ cancelled: true, orderedAt: d("2026-05-01"), value: 999 }),
        order({ orderedAt: d("2025-01-01"), expectedOn: d("2025-01-08"), receivedAt: d("2025-01-08"), value: 1000 }),
      ],
      d("2026-10-04"),
    );
    expect(stats).toEqual({ openOrders: 1, avgLeadDays: 7.3, onTimePct: 67, spendThisYear: 450 });
  });

  it("should say nothing about lead time or punctuality before anything has arrived", () => {
    expect(supplierStats([], d("2026-10-04"))).toEqual({ openOrders: 0, avgLeadDays: null, onTimePct: null, spendThisYear: 0 });
  });
});
