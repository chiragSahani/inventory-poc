import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { PartInsight } from "../models/PartInsight.js";
import { StockMove } from "../models/StockMove.js";
import { bearer, call } from "../test/route-helpers.js";

async function stock(sku: string, qty: number, extra: Record<string, unknown> = {}, cost?: string): Promise<void> {
  await Part.create({ _id: sku, name: `Part ${sku}`, ...extra });
  if (qty > 0) await StockMove.create({ sku, qty, type: "receive", ...(cost ? { unit_cost: cost } : {}) });
}

const mk = async (scope: object, role: "admin" | "manager" | "store" = "admin") =>
  call("post", "/api/stock-counts", await bearer(role), { scope });
const put = async (id: string, sku: string, counted: number, role: "admin" | "manager" | "store" = "admin") =>
  call("put" as "post", `/api/stock-counts/${id}/lines/${sku}`, await bearer(role), { counted });
const act = async (id: string, action: string, role: "admin" | "manager" | "store" = "admin") =>
  call("post", `/api/stock-counts/${id}/${action}`, await bearer(role), {});
const get = async (id: string, role: "admin" | "manager" | "store" = "admin") => call("get", `/api/stock-counts/${id}`, await bearer(role));

describe("choosing what to count", () => {
  it("should pick the parts of a location (rack or bin), a category, an ABC class, or 20 at random", async () => {
    await stock("A-1", 5, { rack: "R1", category: "Brakes" });
    await stock("A-2", 5, { bin: "r1", category: "Brakes" });
    await stock("A-3", 5, { rack: "R2", category: "Filters" });
    await PartInsight.create({ _id: "A-3", avg_daily_usage: 1, std_daily_usage: 0, usage_pattern: "steady", usage_confidence: "High", lead_time_days: 5, lead_time_source: "default", safety_stock: 1, reorder_point: 2, suggested_order_qty: 3, on_hand: 5, on_order: 0, abc: "A", movement_class: "fast", stock_value: 0, annual_value: 0, computed_at: new Date() });
    const lines = async (scope: object): Promise<number> => (await mk(scope)).body.data.lineCount;
    expect(await lines({ type: "location", value: "R1" })).toBe(2);
    expect(await lines({ type: "category", value: "brakes" })).toBe(2);
    expect(await lines({ type: "abc", value: "A" })).toBe(1);
    expect(await lines({ type: "random" })).toBe(3);
  });

  it("should say so when nothing matches, and reject a scope without a value", async () => {
    await stock("A-1", 1, { rack: "R1" });
    const none = await mk({ type: "location", value: "Z9" });
    expect(none.status).toBe(400);
    expect(none.body.error.code).toBe("NO_PARTS");
    expect((await mk({ type: "location" })).status).toBe(400);
  });

  it("should leave every part of a count to the owner", async () => {
    await stock("A-1", 1, { rack: "R1" });
    const id = (await mk({ type: "random" })).body.data.id as string;
    for (const role of ["manager", "store"] as const) {
      expect((await mk({ type: "random" }, role)).status).toBe(403);
      expect((await get(id, role)).status).toBe(403);
      expect((await put(id, "A-1", 1, role)).status).toBe(403);
      expect((await act(id, "finish", role)).status).toBe(403);
      expect((await call("get", "/api/stock-counts", await bearer(role))).status).toBe(403);
    }
  });
});

describe("counting blind, then reviewing", () => {
  it("should hide what is expected until a part is counted, then show it with the difference and its value", async () => {
    await stock("A-1", 10, { rack: "R1" }, "50.00");
    await stock("A-2", 4, { rack: "R1" }, "10.00");
    const id = (await mk({ type: "location", value: "R1" })).body.data.id as string;
    const before = (await get(id)).body.data;
    expect(before.lines.every((l: { expected?: number }) => l.expected === undefined)).toBe(true);
    expect(before.lines.every((l: { counted: number | null }) => l.counted === null)).toBe(true);

    const line = (await put(id, "A-1", 8, "admin")).body.data;
    expect(line).toMatchObject({ sku: "A-1", counted: 8, expected: 10, variance: -2, valueDelta: -100 });
    const after = (await get(id)).body.data;
    expect(after.countedCount).toBe(1);
    expect(after.lines.find((l: { sku: string }) => l.sku === "A-2").expected).toBeUndefined();
  });

  it("should let a part be recounted, and refuse a part that is not in the count or a count that is closed", async () => {
    await stock("A-1", 10, { rack: "R1" });
    await stock("B-1", 3);
    const id = (await mk({ type: "location", value: "R1" })).body.data.id as string;
    await put(id, "A-1", 8);
    expect((await put(id, "A-1", 10)).body.data).toMatchObject({ counted: 10, variance: 0 });
    expect((await put(id, "B-1", 1)).status).toBe(404);
    expect((await put(id, "A-1", -1)).status).toBe(400);
    await act(id, "finish");
    expect((await put(id, "A-1", 9)).status).toBe(409);
  });

  it("should write each difference into the ledger as a count movement on approval, and record the accuracy and value", async () => {
    await stock("A-1", 10, { rack: "R1" }, "50.00");
    await stock("A-2", 4, { rack: "R1" }, "10.00");
    await stock("A-3", 7, { rack: "R1" });
    const id = (await mk({ type: "location", value: "R1" })).body.data.id as string;
    await put(id, "A-1", 8);
    await put(id, "A-2", 4);
    await act(id, "finish");
    // Stock moves while the count is under review; the adjustment is the difference found, not a reset.
    await StockMove.create({ sku: "A-1", qty: 5, type: "receive" });
    const done = await act(id, "approve");
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ status: "approved", accuracyPct: 50, varianceNet: -100, varianceGross: 100 });
    const moves = await StockMove.find({ type: "count" });
    expect(moves.map((m) => [m.sku, m.qty, m.ref])).toEqual([["A-1", -2, `Stock count ${id}`]]);
    expect((await StockMove.find({ sku: "A-1" })).reduce((s, m) => s + m.qty, 0)).toBe(13);
    expect((await StockMove.find({ sku: "A-3" })).length).toBe(1);
    expect((await act(id, "approve")).status).toBe(409);
  });

  it("should not approve a count with nothing counted, and let the owner send it back for more counting", async () => {
    await stock("A-1", 1, { rack: "R1" });
    const id = (await mk({ type: "location", value: "R1" })).body.data.id as string;
    expect((await act(id, "approve")).status).toBe(409);
    await act(id, "finish");
    expect((await act(id, "reopen")).body.data.status).toBe("open");
    expect((await act(id, "approve", "store")).status).toBe(403);
  });
});

describe("export, summary and cadence", () => {
  it("should export the count as CSV", async () => {
    await stock("A-1", 10, { rack: "R1" }, "50.00");
    await stock("A-2", 3, { rack: "R1" });
    const id = (await mk({ type: "location", value: "R1" })).body.data.id as string;
    await put(id, "A-1", 9);
    const res = await call("get", `/api/stock-counts/${id}/export.csv`, await bearer("admin"));
    expect(res.headers["content-type"]).toContain("text/csv");
    const lines = res.text.trim().split("\r\n");
    expect(lines[0]).toBe("Code,Part,Rack,Bin,Expected,Counted,Difference,Value of difference (Rs)");
    expect(lines[1]).toBe("A-1,Part A-1,R1,,10,9,-1,-50");
    expect(lines[2]).toBe("A-2,Part A-2,R1,,,,,");
  });

  it("should give the last count date and accuracy for the dashboard, and which ABC classes are due", async () => {
    await stock("A-1", 5, { rack: "R1" });
    await PartInsight.create({ _id: "A-1", avg_daily_usage: 1, std_daily_usage: 0, usage_pattern: "steady", usage_confidence: "High", lead_time_days: 5, lead_time_source: "default", safety_stock: 1, reorder_point: 2, suggested_order_qty: 3, on_hand: 5, on_order: 0, abc: "A", movement_class: "fast", stock_value: 0, annual_value: 0, computed_at: new Date() });
    expect((await call("get", "/api/stock-counts/summary", await bearer("admin"))).body.data).toEqual({ lastCountAt: null, accuracyPct: null, open: 0 });
    const id = (await mk({ type: "abc", value: "A" })).body.data.id as string;
    await put(id, "A-1", 5);
    await act(id, "approve");
    const summary = (await call("get", "/api/stock-counts/summary", await bearer("admin"))).body.data;
    expect(summary).toMatchObject({ accuracyPct: 100, open: 0 });
    expect(summary.lastCountAt).toBeTruthy();
    const list = await call("get", "/api/stock-counts", await bearer("admin"));
    expect(list.body.data[0]).toMatchObject({ id, status: "approved", accuracyPct: 100 });
    expect(list.body.meta.due.map((d: { abc: string; due: boolean }) => [d.abc, d.due])).toEqual([["A", false], ["B", true], ["C", true]]);
  });
});
