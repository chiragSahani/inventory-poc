import { Types } from "mongoose";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import { Supplier } from "../models/Supplier.js";
import { clearDashboardCache } from "../services/insight-dashboard.service.js";
import type { Role } from "../types/auth.types.js";

const NOW = new Date(2026, 9, 20, 12, 0);
const at = (m: number, d: number): Date => new Date(2026, m, d, 10, 0);

const call = async (path: string, role: Role = "admin", method: "get" | "post" = "get"): Promise<request.Response> =>
  request(app)[method](path).set("Authorization", `Bearer ${await signToken(new Types.ObjectId().toHexString(), role)}`);

async function part(sku: string, category: string, cost: number): Promise<void> {
  await Part.create({ _id: sku, name: `Part ${sku}`, category, min_stock: 2 });
  await StockMove.create({ sku, qty: 500, type: "opening", unit_cost: cost.toFixed(2), created_at: at(5, 1) });
}

const issue = (sku: string, qty: number, when: Date, ref = "Workshop use"): Promise<unknown> =>
  StockMove.create({ sku, qty: -qty, type: "issue", ref, created_at: when });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  clearDashboardCache();
});
afterEach(() => vi.useRealTimers());

describe("GET /api/insights/dashboard", () => {
  it("should total what was issued this month against the same stretch of last month, by category", async () => {
    await part("SP-1", "Brakes", 100);
    await part("SP-2", "Filters", 50);
    await issue("SP-1", 10, at(9, 18));
    await issue("SP-1", 5, at(9, 5));
    await issue("SP-2", 20, at(9, 10));
    await issue("SP-1", 6, at(8, 15));
    await issue("SP-1", 50, at(8, 28));
    await call("/api/insights/run", "admin", "post");

    const res = await call("/api/insights/dashboard?period=month");
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.period).toMatchObject({ key: "month", label: "This month", previousLabel: "last month" });
    expect(d.kpis.consumption).toMatchObject({ value: 2500, previous: 600, deltaPct: 316.7 });
    expect(d.byCategory).toEqual([
      { category: "Brakes", current: 1500, previous: 600 },
      { category: "Filters", current: 1000, previous: 0 },
    ]);
    expect(d.kpis.consumption.bars.reduce((s: number, b: { value: number }) => s + b.value, 0)).toBe(2500);
    expect(d.mostUsed.map((m: { sku: string; units: number; rank: number }) => [m.rank, m.sku, m.units])).toEqual([[1, "SP-1", 15], [2, "SP-2", 20]]);
  });

  it("should rank parts by value issued, with a weekly trend and the days of cover", async () => {
    await part("SP-1", "Brakes", 100);
    await part("SP-2", "Filters", 50);
    await issue("SP-1", 10, at(9, 18));
    await issue("SP-2", 30, at(9, 10));
    await call("/api/insights/run", "admin", "post");
    const d = (await call("/api/insights/dashboard?period=month")).body.data;
    expect(d.mostUsed[0]).toMatchObject({ rank: 1, sku: "SP-2", units: 30, value: 1500 });
    expect(d.mostUsed[0].trend).toHaveLength(8);
    expect(d.mostUsed[0].daysOfCover).not.toBeUndefined();
    expect(d.mostUsed[1]).toMatchObject({ rank: 2, sku: "SP-1" });
  });

  it("should filter by category, and by mechanic or machine through the request an issue points at", async () => {
    await part("SP-1", "Brakes", 100);
    await part("SP-2", "Filters", 50);
    await IssueRequest.create([
      { _id: "R-0001", sku: "SP-1", qty: 4, requested_by: new Types.ObjectId(), requested_by_name: "Rahul Verma", machine: "Press 4", status: "approved" },
      { _id: "R-0002", sku: "SP-1", qty: 6, requested_by: new Types.ObjectId(), requested_by_name: "Imran Sheikh", machine: "Lathe 2", status: "approved" },
    ]);
    await issue("SP-1", 4, at(9, 12), "R-0001 · Press 4");
    await issue("SP-1", 6, at(9, 13), "R-0002 · Lathe 2");
    await issue("SP-2", 10, at(9, 14));
    await call("/api/insights/run", "admin", "post");

    const total = async (q: string): Promise<number> => (await call(`/api/insights/dashboard?period=month&${q}`)).body.data.kpis.consumption.value;
    expect(await total("category=Brakes")).toBe(1000);
    expect(await total("mechanic=Rahul%20Verma")).toBe(400);
    expect(await total("machine=Lathe%202")).toBe(600);
    expect(await total("mechanic=Rahul%20Verma&machine=Lathe%202")).toBe(0);
    const filters = (await call("/api/insights/dashboard?period=month")).body.data.filters;
    expect(filters).toEqual({ categories: ["Brakes", "Filters"], mechanics: ["Imran Sheikh", "Rahul Verma"], machines: ["Lathe 2", "Press 4"] });
  });

  it("should give the cards: stock value with a weekly line, parts to reorder, requests waiting with the oldest", async () => {
    await part("SP-1", "Brakes", 100);
    await issue("SP-1", 495, at(9, 15));
    await IssueRequest.create({ _id: "R-0009", sku: "SP-1", qty: 2, requested_by: new Types.ObjectId(), status: "pending", created_at: at(9, 17) });
    await call("/api/insights/run", "admin", "post");
    const k = (await call("/api/insights/dashboard?period=month")).body.data.kpis;
    expect(k.stockValue.value).toBe(500);
    expect(k.stockValue.spark).toHaveLength(8);
    expect(k.stockValue.spark[0]).toBe(50000);
    expect(k.stockValue.spark[7]).toBe(500);
    expect(k.toReorder.count).toBe(0);
    expect(k.requests.waiting).toBe(1);
    expect(new Date(k.requests.oldestAt).getDate()).toBe(17);
  });

  it("should only be for the owner and managers, and default to the month", async () => {
    expect((await call("/api/insights/dashboard", "store")).status).toBe(403);
    expect((await call("/api/insights/dashboard", "manager")).body.data.period.key).toBe("month");
    expect((await call("/api/insights/dashboard?period=year")).status).toBe(400);
  });

  it("should be empty and clean on a store with no parts", async () => {
    const d = (await call("/api/insights/dashboard?period=week")).body.data;
    expect(d.mostUsed).toEqual([]);
    expect(d.byCategory).toEqual([]);
    expect(d.kpis.consumption.deltaPct).toBeNull();
  });
});

describe("a part's history", () => {
  it("should give 90 days of on-hand levels and who the part went to", async () => {
    await part("SP-1", "Brakes", 100);
    await IssueRequest.create({ _id: "R-0001", sku: "SP-1", qty: 4, requested_by: new Types.ObjectId(), requested_by_name: "Rahul Verma", machine: "Press 4", status: "approved" });
    await issue("SP-1", 4, at(9, 12), "R-0001 · Press 4");
    await issue("SP-1", 3, at(9, 14));
    const res = await call("/api/insights/parts/SP-1/history");
    const d = res.body.data;
    expect(d.levels).toHaveLength(90);
    expect(d.levels.at(-1)).toMatchObject({ onHand: 493 });
    expect(d.levels[0].onHand).toBe(500);
    expect(d.usageByMechanic).toEqual([{ name: "Rahul Verma", units: 4 }, { name: "Not recorded", units: 3 }]);
    expect((await call("/api/insights/parts/NOPE/history")).status).toBe(404);
  });

  it("should list the purchase orders for the part with the supplier and the days they took", async () => {
    await part("SP-1", "Brakes", 100);
    const supplier = await Supplier.create({ name: "Bosch India" });
    await PurchaseOrder.create([
      { _id: "PO-1", supplier_id: supplier._id, stage: "received", lines: [{ sku: "SP-1", qty: 24 }], ordered_at: at(8, 1), received_at: at(8, 8) },
      { _id: "PO-2", supplier_id: supplier._id, stage: "ordered", lines: [{ sku: "SP-1", qty: 12 }, { sku: "SP-9", qty: 1 }], ordered_at: at(9, 15) },
      { _id: "PO-3", supplier_id: supplier._id, stage: "ordered", lines: [{ sku: "SP-9", qty: 5 }] },
    ]);
    const items = (await call("/api/insights/parts/SP-1/purchases")).body.data;
    expect(items.map((p: { id: string }) => p.id)).toHaveLength(2);
    expect(items.find((p: { id: string }) => p.id === "PO-1")).toMatchObject({ supplier: "Bosch India", qty: 24, leadDays: 7, stage: "received" });
    expect(items.find((p: { id: string }) => p.id === "PO-2")).toMatchObject({ qty: 12, leadDays: null });
  });

  it("should show reserved and available stock from the requests still waiting", async () => {
    await part("SP-1", "Brakes", 100);
    await IssueRequest.create({ _id: "R-0003", sku: "SP-1", qty: 30, requested_by: new Types.ObjectId(), status: "pending" });
    await call("/api/insights/run", "admin", "post");
    const d = (await call("/api/insights/parts/SP-1")).body.data;
    expect(d).toMatchObject({ onHand: 500, reserved: 30, available: 470 });
  });
});

describe("the movement log", () => {
  it("should show on hand before and after each movement, newest first, with the person's name", async () => {
    await part("SP-1", "Brakes", 100);
    await issue("SP-1", 10, at(9, 12));
    await issue("SP-1", 5, at(9, 14));
    const res = await call("/api/parts/SP-1/moves?limit=2");
    const rows = res.body.data;
    expect(rows.map((r: { qty: number; before: number; after: number }) => [r.qty, r.before, r.after])).toEqual([[-5, 490, 485], [-10, 500, 490]]);
    const page2 = (await call("/api/parts/SP-1/moves?limit=2&page=2")).body.data;
    expect(page2[0]).toMatchObject({ type: "opening", before: 0, after: 500 });
  });
});
