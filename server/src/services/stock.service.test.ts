import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { getStockOnHand, partCost, partCosts } from "./stock.service.js";

describe("getStockOnHand", () => {
  it("should return 0 when there are no moves", async () => {
    await expect(getStockOnHand("P-1")).resolves.toBe(0);
  });

  it("should sum several receive and issue moves", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    await StockMove.create([
      { sku: "P-1", qty: 10, type: "receive" },
      { sku: "P-1", qty: -3, type: "issue" },
      { sku: "P-1", qty: 5, type: "receive" },
    ]);
    await expect(getStockOnHand("P-1")).resolves.toBe(12);
  });

  it("should exclude moves for another sku", async () => {
    await Part.create([
      { _id: "P-1", name: "Bearing" },
      { _id: "P-2", name: "Belt" },
    ]);
    await StockMove.create([
      { sku: "P-1", qty: 10, type: "receive" },
      { sku: "P-2", qty: 50, type: "receive" },
    ]);
    await expect(getStockOnHand("P-1")).resolves.toBe(10);
  });
});

describe("partCosts", () => {
  it("should match partCost for each sku and skip parts with no costed receipts", async () => {
    await StockMove.create([
      { sku: "P-1", qty: 10, type: "receive", unit_cost: "10.00" },
      { sku: "P-1", qty: 30, type: "receive", unit_cost: "20.00" },
      { sku: "P-2", qty: 4, type: "receive", unit_cost: "7.25" },
      { sku: "P-3", qty: 5, type: "receive" },
    ]);
    const batch = await partCosts(["P-1", "P-2", "P-3"]);
    expect(batch.get("P-1")).toBe(await partCost("P-1"));
    expect(batch.get("P-2")).toBe(7.25);
    expect(batch.has("P-3")).toBe(false);
  });
});
