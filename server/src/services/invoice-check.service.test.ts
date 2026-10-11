import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import { lastCosts } from "./invoice-check.service.js";

const supplier = new Types.ObjectId();
const po = (id: string, daysAgo: number, lines: object[]): Promise<unknown> =>
  PurchaseOrder.collection.insertOne({
    _id: id as never,
    supplier_id: supplier,
    lines,
    stage: "ordered",
    created_at: new Date(Date.now() - daysAgo * 86_400_000),
  });

describe("lastCosts", () => {
  it("should use the part price, then the received average, then the newest order rate", async () => {
    await StockMove.create({ sku: "P-2", qty: 4, type: "receive", unit_cost: "7.25" });
    await po("PO-1", 5, [{ sku: "P-3", qty: 1, rate: 11 }, { sku: "P-4", qty: 1 }]);
    await po("PO-2", 1, [{ sku: "P-3", qty: 1, rate: 12 }]);
    const costs = await lastCosts([
      { _id: "P-1", price: { toString: () => "3.5" } },
      { _id: "P-2" },
      { _id: "P-3" },
      { _id: "P-4" },
      { _id: "P-5" },
    ]);
    expect([...costs]).toEqual([
      ["P-1", 3.5],
      ["P-2", 7.25],
      ["P-3", 12],
    ]);
  });
});
