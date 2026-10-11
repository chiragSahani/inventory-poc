import { describe, expect, it } from "vitest";

import { maskFor, seesMoney, stripMoney } from "./money-mask.js";

describe("stripMoney", () => {
  it("should remove money keys at any depth and keep quantities and percentages", () => {
    const out = stripMoney({ sku: "A", price: 5, onHand: 3, lines: [{ qty: 2, rate: 9, gstRate: 18, gstin: "X" }] });
    expect(out).toEqual({ sku: "A", onHand: 3, lines: [{ qty: 2, gstRate: 18, gstin: "X" }] });
  });

  it("should not mutate its input", () => {
    const input = { price: 1, nested: { cost: 2, qty: 1 } };
    stripMoney(input);
    expect(input).toEqual({ price: 1, nested: { cost: 2, qty: 1 } });
  });

  it("should keep a pagination total but drop an order total, and drop an emptied totals object", () => {
    expect(stripMoney({ items: [], total: 4, page: 1 })).toEqual({ items: [], total: 4, page: 1 });
    expect(stripMoney({ id: "PO-1", totals: { subtotal: 1, gst: 2, total: 3 } })).toEqual({ id: "PO-1" });
  });

  it("should keep a counts-only totals object", () => {
    expect(stripMoney({ totals: { out: 1, low: 2 } })).toEqual({ totals: { out: 1, low: 2 } });
  });

  it("should keep a stock-count scope value but drop other values", () => {
    expect(stripMoney({ scope: { type: "location", value: "R1" }, health: { low: { parts: 2, value: 90 } } })).toEqual({
      scope: { type: "location", value: "R1" },
      health: { low: { parts: 2 } },
    });
  });

  it("should drop the rate-vs-cost flag because its message quotes a cost", () => {
    const flags = [{ kind: "qty-vs-po", message: "a" }, { kind: "rate-vs-cost", message: "b (250)" }];
    expect(stripMoney({ flags })).toEqual({ flags: [flags[0]] });
  });

  it("should drop money columns, facts and charts from a report table", () => {
    const t = {
      columns: [{ key: "name", type: "text" }, { key: "value", type: "money" }, { key: "units", type: "int" }],
      rows: [{ name: "A", value: 5, units: 2 }],
      totals: { name: "Total", value: 5, units: 2 },
      facts: [{ label: "Value", value: 5, type: "money" }, { label: "Units", value: 2, type: "int" }],
      chart: { kind: "bar", unit: "money", points: [{ label: "A", value: 5 }] },
      total: 1,
    };
    expect(stripMoney(t)).toEqual({
      columns: [{ key: "name", type: "text" }, { key: "units", type: "int" }],
      rows: [{ name: "A", units: 2 }],
      totals: { name: "Total", units: 2 },
      facts: [{ label: "Units", value: 2, type: "int" }],
      total: 1,
    });
  });
});

describe("maskFor", () => {
  it.each([["admin", true], ["supplier", true], ["manager", false], ["store", false], ["mechanic", false]] as const)(
    "should answer %s sees money = %s",
    (role, expected) => {
      expect(seesMoney(role)).toBe(expected);
      expect("price" in maskFor(role, { price: 1 })).toBe(expected);
    },
  );
});
