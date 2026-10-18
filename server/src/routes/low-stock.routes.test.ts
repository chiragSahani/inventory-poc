import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { Part } from "../models/Part.js";
import { ReorderRequest } from "../models/ReorderRequest.js";
import { StockMove } from "../models/StockMove.js";
import type { Role } from "../types/auth.types.js";

const userId = new Types.ObjectId();
const call = async (
  method: "get" | "post",
  path: string,
  role: Role,
  body?: object,
): Promise<request.Response> => {
  const req = request(app)[method](path).set(
    "Authorization",
    `Bearer ${await signToken(userId.toHexString(), role)}`,
  );
  return body ? req.send(body) : req;
};

async function part(sku: string, onHand: number, minStock: number, name = `Part ${sku}`): Promise<void> {
  await Part.create({ _id: sku, name, part_no: `PN-${sku}`, min_stock: minStock });
  if (onHand) await StockMove.create({ sku, qty: onHand, type: "receive" });
}

describe("GET /api/low-stock", () => {
  it("should list parts at or below their reorder level, out of stock first, with a suggested quantity", async () => {
    await part("SP-1", 3, 5, "Air filter");
    await part("SP-2", 0, 4, "Fan belt");
    await part("SP-3", 9, 5, "Healthy part");
    const res = await call("get", "/api/low-stock?status=to-order", "store");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      { partId: "SP-2", name: "Fan belt", partNo: "PN-SP-2", onHand: 0, reorderAt: 4, suggestedQty: 8 },
      { partId: "SP-1", name: "Air filter", partNo: "PN-SP-1", onHand: 3, reorderAt: 5, suggestedQty: 7 },
    ]);
    expect(res.body.meta.totals).toEqual({ out: 1, low: 1, toOrder: 2, ordered: 0 });
  });

  it("should use the suggested reorder level when none is typed in, and list an empty part with no level", async () => {
    await Part.create({ _id: "SP-5", name: "Suggested", part_no: "PN-SP-5" });
    await StockMove.create({ sku: "SP-5", qty: 4, type: "opening" });
    await Part.db.collection<{ _id: string; reorder_point: number }>("part_insights").insertOne({ _id: "SP-5", reorder_point: 6 });
    await Part.create({ _id: "SP-6", name: "Never stocked" });
    await Part.create({ _id: "SP-7", name: "No level yet" });
    await StockMove.create({ sku: "SP-7", qty: 3, type: "opening" });
    const res = await call("get", "/api/low-stock?status=to-order", "store");
    expect(res.body.data.map((r: { partId: string; reorderAt: number }) => [r.partId, r.reorderAt])).toEqual([
      ["SP-6", 0],
      ["SP-5", 6],
    ]);
    expect(res.body.meta.totals).toMatchObject({ out: 1, low: 1, toOrder: 2 });
  });

  it("should return 403 for a mechanic", async () => {
    expect((await call("get", "/api/low-stock", "mechanic")).status).toBe(403);
  });
});

describe("POST /api/orders", () => {
  it("should move the picked parts to Ordered with their quantity until stock is received", async () => {
    await part("SP-1", 3, 5);
    await part("SP-2", 0, 4);
    const res = await call("post", "/api/orders", "admin", { items: [{ partId: "SP-2", qty: 10 }] });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ ordered: 1, message: "1 part marked as ordered." });

    const toOrder = await call("get", "/api/low-stock?status=to-order", "admin");
    expect(toOrder.body.data.map((i: { partId: string }) => i.partId)).toEqual(["SP-1"]);
    const ordered = await call("get", "/api/low-stock?status=ordered", "admin");
    expect(ordered.body.data[0]).toMatchObject({ partId: "SP-2", orderedQty: 10 });
    expect(ordered.body.meta.oldestOrderedAt).toEqual(ordered.body.data[0].orderedAt);

    await call("post", "/api/parts/SP-2/moves", "admin", { type: "receive", qty: 10 });
    expect((await call("get", "/api/low-stock?status=ordered", "admin")).body.data).toEqual([]);
  });

  it("should turn an open request into the order instead of adding a second one", async () => {
    await part("SP-1", 1, 5);
    await ReorderRequest.create({ sku: "SP-1", qty: 3, requested_by: userId });
    await call("post", "/api/orders", "manager", { items: [{ partId: "SP-1", qty: 12 }] });
    const docs = await ReorderRequest.find({ sku: "SP-1" });
    expect(docs.map((d) => [d.status, d.qty])).toEqual([["ordered", 12]]);
  });

  it("should not order a part twice", async () => {
    await part("SP-1", 1, 5);
    await call("post", "/api/orders", "admin", { items: [{ partId: "SP-1", qty: 4 }] });
    const again = await call("post", "/api/orders", "admin", { items: [{ partId: "SP-1", qty: 4 }] });
    expect(again.body.data.ordered).toBe(0);
    expect(await ReorderRequest.countDocuments()).toBe(1);
  });

  it("should reject unknown parts, duplicates and a store user", async () => {
    await part("SP-1", 1, 5);
    expect((await call("post", "/api/orders", "admin", { items: [{ partId: "NOPE", qty: 1 }] })).status).toBe(404);
    const dup = await call("post", "/api/orders", "admin", {
      items: [{ partId: "SP-1", qty: 1 }, { partId: "SP-1", qty: 2 }],
    });
    expect(dup.status).toBe(400);
    expect((await call("post", "/api/orders", "store", { items: [{ partId: "SP-1", qty: 1 }] })).status).toBe(403);
    expect(await ReorderRequest.countDocuments()).toBe(0);
  });
});
