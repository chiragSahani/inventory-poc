import { describe, expect, it } from "vitest";

import { invoiceFlags, lineAmounts, sumAmounts } from "./invoice-flags.js";

const names = new Map([["A", "Brake pad"], ["B", "Oil filter"]]);

describe("invoiceFlags", () => {
  it("should flag a quantity that differs from the order, a part not on it, and a rate more than 10% off the last cost", () => {
    const flags = invoiceFlags({
      lines: [
        { description: "pad", partId: "A", qty: 6, rate: 300 },
        { description: "filter", partId: "B", qty: 2, rate: 100 },
        { description: "belt", partId: "C", qty: 1, rate: null },
      ],
      poLines: [{ sku: "A", qty: 4 }, { sku: "B", qty: 2 }],
      lastCost: new Map([["A", 250], ["B", 100]]),
      duplicate: false,
      names,
    });
    expect(flags.map((f) => [f.kind, f.line])).toEqual([["qty-vs-po", 0], ["rate-vs-cost", 0], ["qty-vs-po", 2]]);
    expect(flags[0].message).toBe("Brake pad: the invoice has 6, the order has 4.");
    expect(flags[1].message).toContain("up 20%");
  });

  it("should leave a rate within 10% alone, and say nothing about orders when there is none", () => {
    expect(
      invoiceFlags({ lines: [{ description: "x", partId: "A", qty: 9, rate: 260 }], lastCost: new Map([["A", 250]]), duplicate: false, names }),
    ).toEqual([]);
  });

  it("should flag a duplicate on the whole invoice", () => {
    const flags = invoiceFlags({ lines: [], lastCost: new Map(), duplicate: true, names });
    expect(flags).toEqual([{ kind: "duplicate", message: expect.stringContaining("already in the system") }]);
  });
});

describe("amounts", () => {
  it("should work out taxable value, GST and total per line and for the invoice", () => {
    const a = lineAmounts({ qty: 3, rate: 33.33, gstRate: 18 });
    expect(a).toEqual({ taxable: 99.99, gst: 18, total: 117.99 });
    expect(sumAmounts([a, lineAmounts({ qty: 2, rate: 100, gstRate: null })])).toEqual({ taxable: 299.99, gst: 18, total: 317.99 });
  });
});
