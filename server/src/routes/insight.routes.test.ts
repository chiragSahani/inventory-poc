import { Types } from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import {
  announceMovement,
  onMovementRecorded,
} from "../lib/movement-events.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import { claimDailyRun } from "../repositories/insight.repository.js";
import { setPoFields } from "../repositories/purchase-order.repository.js";
import { recomputeParts } from "../services/insight.service.js";
import { cancelPo, sendPo } from "../services/purchase-order-flow.service.js";
import type { Role } from "../types/auth.types.js";

const DAY = 86_400_000;
const ago = (days: number): Date => new Date(Date.now() - days * DAY);
const supplierId = new Types.ObjectId();

const call = async (
  method: "get" | "post",
  path: string,
  role: Role = "admin",
): Promise<request.Response> =>
  request(app)
    [method](path)
    .set(
      "Authorization",
      `Bearer ${await signToken(new Types.ObjectId().toHexString(), role)}`,
    );

async function steadyPart(
  sku: string,
  opts: {
    perDay?: number;
    onHand?: number;
    minStock?: number;
    category?: string;
    cost?: number;
  } = {},
): Promise<void> {
  const perDay = opts.perDay ?? 2;
  await Part.create({
    _id: sku,
    name: `Part ${sku}`,
    category: opts.category ?? "Brakes",
    min_stock: opts.minStock,
    price: opts.cost ? opts.cost.toFixed(2) : undefined,
  });
  const moves = [
    {
      sku,
      qty: 1000,
      type: "opening",
      created_at: ago(120),
      unit_cost: (opts.cost ?? 100).toFixed(2),
    },
  ];
  for (let i = 1; i <= 90; i++)
    moves.push({
      sku,
      qty: -perDay,
      type: "issue",
      created_at: ago(i),
      unit_cost: undefined as never,
    });
  const left = 1000 - 90 * perDay;
  const want = opts.onHand ?? left;
  if (want !== left)
    moves.push({
      sku,
      qty: want - left,
      type: "adjust",
      created_at: ago(0.5),
      unit_cost: undefined as never,
    });
  await StockMove.insertMany(moves);
}

afterEach(() => vi.restoreAllMocks());

describe("insights", () => {
  it("should work out usage, reorder point, cover and value from the ledger, with the reasons in words", async () => {
    await steadyPart("SP-1", { perDay: 2, onHand: 12, cost: 150 });
    const run = await call("post", "/api/insights/run");
    expect(run.body.data).toEqual({ parts: 1 });

    const res = await call("get", "/api/insights/parts/SP-1");
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.avgDailyUsage).toBeCloseTo(2, 0);
    expect(d.leadTimeDays).toBe(7);
    expect(d.leadTimeSource).toBe("default");
    expect(d.abc).toBe("A");
    expect(d.reorderPoint.suggested).toBeGreaterThanOrEqual(14);
    expect(d.reorderPoint.manual).toBeNull();
    expect(d.reorderPoint.effective).toBe(d.reorderPoint.suggested);
    expect(d.daysOfCover).toBeCloseTo(6, 0);
    expect(d.suggestedOrderQty).toBeGreaterThan(0);
    expect(d.avgCost).toBe(150);
    expect(d.stockValue).toBe(12 * 150);
    expect(d.reasons.cover).toMatch(
      /Using about 2 a day over the last 90 days; the supplier usually delivers in 7 days\./,
    );
  });

  it("should learn the lead time from purchase orders and count what is already on order", async () => {
    await steadyPart("SP-1", { onHand: 12 });
    await PurchaseOrder.create([
      {
        _id: "PO-1",
        supplier_id: supplierId,
        stage: "received",
        lines: [{ sku: "SP-1", qty: 50 }],
        ordered_at: ago(40),
        received_at: ago(34),
      },
      {
        _id: "PO-2",
        supplier_id: supplierId,
        stage: "received",
        lines: [{ sku: "SP-1", qty: 50 }],
        ordered_at: ago(20),
        received_at: ago(12),
      },
      {
        _id: "PO-3",
        supplier_id: supplierId,
        stage: "ordered",
        lines: [{ sku: "SP-1", qty: 30 }],
        ordered_at: ago(1),
      },
      {
        _id: "PO-4",
        supplier_id: supplierId,
        stage: "draft",
        lines: [{ sku: "SP-1", qty: 999 }],
      },
    ]);
    await call("post", "/api/insights/run");
    const d = (await call("get", "/api/insights/parts/SP-1")).body.data;
    expect(d.leadTimeSource).toBe("learned");
    expect(d.leadTimeDays).toBe(7);
    expect(d.onOrder).toBe(30);
  });

  it("should keep the manual reorder level until the suggestion is accepted", async () => {
    await steadyPart("SP-1", { onHand: 12, minStock: 5 });
    await call("post", "/api/insights/run");
    const before = (await call("get", "/api/insights/parts/SP-1")).body.data;
    expect(before.reorderPoint).toMatchObject({ manual: 5, effective: 5 });
    expect(before.reorderPoint.suggested).not.toBe(5);

    const accepted = await call(
      "post",
      "/api/insights/parts/SP-1/accept-reorder",
    );
    expect(accepted.body.data.reorderPoint).toMatchObject({
      manual: before.reorderPoint.suggested,
      effective: before.reorderPoint.suggested,
    });
    expect((await Part.findById("SP-1"))?.min_stock).toBe(
      before.reorderPoint.suggested,
    );
  });

  it("should refuse to accept when there is no suggestion, and say when there are no figures yet", async () => {
    await Part.create({ _id: "SP-9", name: "Never used" });
    expect((await call("get", "/api/insights/parts/SP-9")).status).toBe(404);
    await call("post", "/api/insights/run");
    expect(
      (await call("post", "/api/insights/parts/SP-9/accept-reorder")).body.error
        .code,
    ).toBe("NO_SUGGESTION");
    expect((await call("get", "/api/insights/parts/NOPE")).status).toBe(404);
  });

  it("should classify ABC across parts, call unused old stock dead, and total the value", async () => {
    await steadyPart("SP-1", { perDay: 5, cost: 400, category: "Brakes" });
    await steadyPart("SP-2", { perDay: 1, cost: 20, category: "Filters" });
    await Part.create({
      _id: "SP-3",
      name: "Old stock",
      category: "Filters",
      price: "50.00",
    });
    await StockMove.create({
      sku: "SP-3",
      qty: 10,
      type: "opening",
      created_at: ago(300),
    });
    await call("post", "/api/insights/run");

    const abc = async (sku: string): Promise<string> =>
      (await call("get", `/api/insights/parts/${sku}`)).body.data.abc;
    expect(await abc("SP-1")).toBe("A");
    expect(await abc("SP-3")).toBe("C");
    const dead = (await call("get", "/api/insights/parts/SP-3")).body.data;
    expect(dead.movementClass).toBe("dead");
    expect(dead.avgCost).toBe(50);

    const s = (await call("get", "/api/insights/summary")).body.data;
    expect(s.deadStockValue).toBe(500);
    expect(s.movement.dead).toBe(1);
    expect(s.abc.A.parts).toBeGreaterThanOrEqual(1);
    expect(
      s.valueByCategory.map((c: { category: string }) => c.category).sort(),
    ).toEqual(["Brakes", "Filters"]);
    expect(s.stockValue).toBeCloseTo(
      s.valueByCategory.reduce(
        (t: number, c: { value: number }) => t + c.value,
        0,
      ),
      5,
    );
    expect(s.health.notMoving.parts).toBe(1);
  });

  it("should list the parts that run out soonest, with the reason", async () => {
    await steadyPart("SP-1", { perDay: 2, onHand: 6 });
    await steadyPart("SP-2", { perDay: 1, onHand: 300 });
    await call("post", "/api/insights/run");
    const soon = (await call("get", "/api/insights/summary")).body.data
      .runsOutSoonest;
    expect(soon[0]).toMatchObject({ sku: "SP-1", onHand: 6 });
    expect(soon[0].daysOfCover).toBeLessThan(soon[1].daysOfCover);
    expect(soon[0].reason).toMatch(/Using about/);
  });

  it("should drop figures for a part that no longer exists", async () => {
    await steadyPart("SP-1");
    await call("post", "/api/insights/run");
    await Part.deleteOne({ _id: "SP-1" });
    await call("post", "/api/insights/run");
    expect(
      (await call("get", "/api/insights/summary")).body.data.stockValue,
    ).toBe(0);
  });

  it("should limit who can read, accept and run", async () => {
    await steadyPart("SP-1");
    expect((await call("post", "/api/insights/run", "manager")).status).toBe(
      403,
    );
    expect((await call("get", "/api/insights/summary", "store")).status).toBe(
      403,
    );
    expect(
      (await call("get", "/api/insights/parts/SP-1", "mechanic")).status,
    ).toBe(403);
    expect(
      (await call("post", "/api/insights/parts/SP-1/accept-reorder", "store"))
        .status,
    ).toBe(403);
    expect(
      (await call("get", "/api/insights/summary", "supplier")).status,
    ).toBe(403);
  });
});

describe("keeping figures fresh", () => {
  it("should announce a recorded stock movement, so the figures for that part can be refreshed", async () => {
    const seen: string[] = [];
    const stop = onMovementRecorded((sku) => seen.push(sku));
    await StockMove.create({ sku: "SP-1", qty: 5, type: "receive" });
    stop();
    expect(seen).toEqual(["SP-1"]);
    announceMovement("ignored");
    expect(seen).toEqual(["SP-1"]);
  });

  it("should announce each movement when moves are written in bulk, as a parts import does", async () => {
    const seen: string[] = [];
    const stop = onMovementRecorded((sku) => seen.push(sku));
    await StockMove.insertMany([
      { sku: "SP-1", qty: 5, type: "opening" },
      { sku: "SP-2", qty: 3, type: "opening" },
    ]);
    stop();
    expect(seen).toEqual(["SP-1", "SP-2"]);
  });

  it("should announce a new part even when it is added with nothing on the shelf", async () => {
    const seen: string[] = [];
    const stop = onMovementRecorded((sku) => seen.push(sku));
    const auth = `Bearer ${await signToken(new Types.ObjectId().toHexString(), "admin")}`;
    const one = await request(app).post("/api/parts").set("Authorization", auth).send({ price: 100, sku: "TST-1", name: "Empty one", openingStock: 0 });
    expect(one.status).toBe(201);
    const bulk = await request(app).post("/api/parts/import").set("Authorization", auth)
      .send({ rows: [{ row: 2, cells: ["Empty two", "TST-2", 0, 450] }], mapping: { fields: { name: 0, code: 1, qty: 2, price: 3 } }, onExisting: "skip" });
    expect(bulk.body.data.added).toBe(1);
    stop();
    expect(seen).toEqual(["TST-1", "TST-2"]);
  });

  it("should announce a part when its price changes, so its stock value is worked out again", async () => {
    await Part.create({ _id: "SP-1", name: "Pin", price: "10.00" });
    const seen: string[] = [];
    const stop = onMovementRecorded((sku) => seen.push(sku));
    const patch = async (body: object): Promise<request.Response> =>
      request(app).patch("/api/parts/SP-1").set("Authorization", `Bearer ${await signToken(new Types.ObjectId().toHexString(), "admin")}`).send(body);
    expect((await patch({ name: "Pin" })).status).toBe(200);
    expect((await patch({ price: 25 })).status).toBe(200);
    stop();
    expect(seen).toEqual(["SP-1"]);
  });

  it("should announce a part when its lead time, MOQ or pack size changes, since they set the reorder point", async () => {
    await Part.create({ _id: "SP-1", name: "Pin", lead_days: 5, price: "5.00" });
    const seen: string[] = [];
    const stop = onMovementRecorded((sku) => seen.push(sku));
    const patch = async (body: object): Promise<request.Response> =>
      request(app).patch("/api/parts/SP-1").set("Authorization", `Bearer ${await signToken(new Types.ObjectId().toHexString(), "admin")}`).send(body);
    expect((await patch({ leadDays: 5 })).status).toBe(200);
    expect((await patch({ leadDays: 9 })).status).toBe(200);
    expect((await patch({ moq: 10 })).status).toBe(200);
    expect((await patch({ packSize: 6 })).status).toBe(200);
    stop();
    expect(seen).toEqual(["SP-1", "SP-1", "SP-1"]);
  });

  it("should announce an order's parts when it is sent or cancelled, since what is on order changes", async () => {
    const user = { sub: new Types.ObjectId().toHexString(), role: "admin" as const };
    await PurchaseOrder.create({ _id: "PO-9", supplier_id: supplierId, stage: "draft", lines: [{ sku: "SP-1", qty: 5 }, { sku: "SP-2", qty: 2 }] });
    const seen: string[] = [];
    const stop = onMovementRecorded((sku) => seen.push(sku));
    await setPoFields("PO-9", { notes: "Call first" });
    expect(seen).toEqual([]);
    await sendPo("PO-9", user);
    expect(seen).toEqual(["SP-1", "SP-2"]);
    await cancelPo("PO-9", user);
    stop();
    expect(seen).toEqual(["SP-1", "SP-2", "SP-1", "SP-2"]);
  });

  it("should refresh just one part, keeping its ABC class from the last full run", async () => {
    await steadyPart("SP-1", { perDay: 5, cost: 400, onHand: 100 });
    await steadyPart("SP-2", { perDay: 1, cost: 20, onHand: 100 });
    await call("post", "/api/insights/run");
    await StockMove.create({ sku: "SP-1", qty: -90, type: "issue" });
    await recomputeParts(["SP-1"]);
    const one = (await call("get", "/api/insights/parts/SP-1")).body.data;
    expect(one.onHand).toBe(10);
    expect(one.abc).toBe("A");
    expect(
      (await call("get", "/api/insights/parts/SP-2")).body.data.onHand,
    ).toBe(100);
  });

  it("should let only the first server claim a day's run", async () => {
    expect(await claimDailyRun("2026-10-04")).toBe(true);
    expect(await claimDailyRun("2026-10-04")).toBe(false);
    expect(await claimDailyRun("2026-10-05")).toBe(true);
  });
});
