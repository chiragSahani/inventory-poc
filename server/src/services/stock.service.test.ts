import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { getStockOnHand, partCost, partCosts, repairOnHand } from "./stock.service.js";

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

describe("kept stock balance", () => {
  const onHand = async (sku: string): Promise<number | undefined> => (await Part.findById(sku).lean())?.on_hand;

  it("should follow the ledger through single moves, bulk inserts and transactions", async () => {
    await Part.create([{ _id: "P-1", name: "Bearing" }, { _id: "P-2", name: "Belt" }]);
    expect(await onHand("P-1")).toBe(0);
    await StockMove.create({ sku: "P-1", qty: 10, type: "receive" });
    await StockMove.insertMany([
      { sku: "P-1", qty: -3, type: "issue" },
      { sku: "P-2", qty: 7, type: "opening" },
      { sku: "P-1", qty: -1, type: "issue" },
    ]);
    const session = await mongoose.startSession();
    await session.withTransaction(async () => {
      await StockMove.create([{ sku: "P-2", qty: -2, type: "issue" }], { session });
    });
    await session.endSession();
    expect([await onHand("P-1"), await onHand("P-2")]).toEqual([6, 5]);
    expect([await getStockOnHand("P-1"), await getStockOnHand("P-2")]).toEqual([6, 5]);
  });

  it("should not count a move whose transaction is rolled back", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const session = await mongoose.startSession();
    await expect(
      session.withTransaction(async () => {
        await StockMove.create([{ sku: "P-1", qty: 4, type: "receive" }], { session });
        throw new Error("stop");
      }),
    ).rejects.toThrow("stop");
    await session.endSession();
    expect(await onHand("P-1")).toBe(0);
  });

  it("should put drifted or missing balances back to the ledger sum when repaired", async () => {
    await Part.create([{ _id: "P-1", name: "Bearing" }, { _id: "P-2", name: "Belt" }, { _id: "P-3", name: "Pin" }]);
    await StockMove.create([{ sku: "P-1", qty: 9, type: "receive" }, { sku: "P-2", qty: 3, type: "receive" }]);
    await Part.updateOne({ _id: "P-1" }, { $set: { on_hand: 99 } });
    await Part.collection.updateOne({ _id: "P-2" as never }, { $unset: { on_hand: "" } });
    await repairOnHand();
    expect([await onHand("P-1"), await onHand("P-2"), await onHand("P-3")]).toEqual([9, 3, 0]);
  });
});
