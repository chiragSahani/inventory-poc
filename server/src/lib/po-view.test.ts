import { describe, expect, it } from "vitest";

import { isFullyReceived, isOverdue, poStatus, poTotals } from "./po-view.js";

describe("poTotals", () => {
  it("should add GST per line and round to paise", () => {
    expect(poTotals([{ sku: "A", qty: 3, rate: 33.33, gstRate: 18 }, { sku: "B", qty: 2, rate: 100 }])).toEqual({
      subtotal: 299.99,
      gst: 18,
      total: 317.99,
    });
  });
  it("should count a line with no rate as nothing", () => {
    expect(poTotals([{ sku: "A", qty: 5 }]).total).toBe(0);
  });
});

describe("poStatus", () => {
  const lines = [{ qty: 4, receivedQty: 0 }];
  it("should read draft, sent, partly, received and cancelled from the stage and the receipts", () => {
    expect(poStatus({ stage: "draft", cancelled: false, lines })).toBe("draft");
    expect(poStatus({ stage: "ordered", cancelled: false, lines })).toBe("sent");
    expect(poStatus({ stage: "transit", cancelled: false, lines: [{ qty: 4, receivedQty: 1 }] })).toBe("partly");
    expect(poStatus({ stage: "received", cancelled: false, lines })).toBe("received");
    expect(poStatus({ stage: "ordered", cancelled: true, lines })).toBe("cancelled");
  });
});

describe("overdue and complete", () => {
  it("should be overdue only when open and past the expected date", () => {
    expect(isOverdue("sent", "2026-10-01", "2026-10-04")).toBe(true);
    expect(isOverdue("partly", "2026-10-04", "2026-10-04")).toBe(false);
    expect(isOverdue("received", "2026-10-01", "2026-10-04")).toBe(false);
    expect(isOverdue("sent", undefined, "2026-10-04")).toBe(false);
  });
  it("should be complete when every line has all it ordered", () => {
    expect(isFullyReceived([{ qty: 2, receivedQty: 2 }, { qty: 1, receivedQty: 3 }])).toBe(true);
    expect(isFullyReceived([{ qty: 2, receivedQty: 1 }])).toBe(false);
    expect(isFullyReceived([])).toBe(false);
  });
});
