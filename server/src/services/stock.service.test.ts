import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { getStockOnHand } from "./stock.service.js";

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
