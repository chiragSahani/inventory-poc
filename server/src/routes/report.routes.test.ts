import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";

import { dayKey, resolveRange } from "../lib/report/table.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockCount } from "../models/StockCount.js";
import { StockMove } from "../models/StockMove.js";
import { recomputeAll } from "../services/insight.service.js";
import { bearer, call, seedSupplier } from "../test/route-helpers.js";

const DAY = 86_400_000;
const ago = (days: number): Date => new Date(Date.now() - days * DAY);
// The last 30 days, so a test does not depend on which day of the month it runs.
const RECENT = `period=custom&from=${dayKey(ago(30))}&to=${dayKey(new Date())}`;
const get = async (path: string, role: "admin" | "manager" | "store" = "admin"): Promise<Awaited<ReturnType<typeof call>>> => call("get", path, await bearer(role));

async function seed(): Promise<{ supplier: string }> {
  const supplier = await seedSupplier("Acme Bearings");
  await Part.create([
    { _id: "SP-1", name: "Brake pad set", category: "Brakes", min_stock: 5, price: "100", supplier_id: supplier },
    { _id: "SP-2", name: "Oil filter", category: "Filters", min_stock: 4, price: "50" },
    { _id: "SP-3", name: "Old gasket", category: "Filters", min_stock: 0, price: "20" },
  ]);
  await StockMove.insertMany([
    { sku: "SP-1", qty: 10, type: "opening", unit_cost: "100", created_at: ago(60) },
    { sku: "SP-2", qty: 20, type: "opening", unit_cost: "50", created_at: ago(60) },
    { sku: "SP-3", qty: 10, type: "opening", unit_cost: "20", created_at: ago(400) },
    { sku: "SP-1", qty: -8, type: "issue", ref: "R-1", created_at: ago(1) },
    { sku: "SP-2", qty: -2, type: "issue", ref: "R-2", created_at: ago(1) },
    { sku: "SP-2", qty: 1, type: "reversal", ref: "R-2", created_at: ago(1) },
  ]);
  await recomputeAll();
  return { supplier };
}

describe("reports access", () => {
  it("should list the reports for the owner only", async () => {
    expect((await call("get", "/api/reports")).status).toBe(401);
    expect((await get("/api/reports", "store")).status).toBe(403);
    expect((await get("/api/reports", "manager")).status).toBe(403);
    expect((await get("/api/reports/consumption", "manager")).status).toBe(403);
    const res = await get("/api/reports", "admin");
    expect(res.status).toBe(200);
    expect(res.body.data.map((r: { id: string }) => r.id)).toContain("valuation");
    expect((await get("/api/reports/valuation", "store")).status).toBe(403);
    expect((await get("/api/reports/valuation/export?format=pdf", "store")).status).toBe(403);
  });

  it("should say a report doesn't exist, and refuse a bad date range", async () => {
    expect((await get("/api/reports/nope")).status).toBe(404);
    expect((await get("/api/reports/consumption?period=custom&from=2026-05-02&to=2026-05-01")).status).toBe(400);
    expect((await get("/api/reports/consumption?period=custom")).status).toBe(400);
    expect((await get("/api/reports/consumption?by=colour")).status).toBe(400);
  });
});

describe("stock reports", () => {
  it("should value the stock by part and by category", async () => {
    await seed();
    const t = (await get("/api/reports/valuation")).body.data;
    expect(t.facts[0]).toMatchObject({ label: "Stock value", value: 2 * 100 + 19 * 50 + 10 * 20 });
    expect(t.rows[0]).toMatchObject({ sku: "SP-2", onHand: 19, value: 950 });
    expect(t.chart.points.find((p: { label: string }) => p.label === "Filters").value).toBe(1150);
    expect((await get("/api/reports/valuation?category=Brakes")).body.data.rows).toHaveLength(1);
  });

  it("should list dead stock with the money tied up and how long it has sat", async () => {
    await seed();
    const t = (await get("/api/reports/dead-slow")).body.data;
    const gasket = t.rows.find((r: { sku: string }) => r.sku === "SP-3");
    expect(gasket).toMatchObject({ kind: "Dead", value: 200, lastIssued: null, daysIdle: null });
    expect(t.rows.map((r: { kind: string }) => r.kind)).not.toContain("Fast");
  });

  it("should rank parts by yearly use and give a running share", async () => {
    await seed();
    const t = (await get("/api/reports/abc")).body.data;
    expect(t.rows[0].sku).toBe("SP-1");
    expect(t.rows[t.rows.length - 1].cumulative).toBe(100);
    expect(["A", "B", "C"]).toContain(t.rows[0].abc);
  });

  it("should suggest what to reorder, with the vendor and a cost", async () => {
    await seed();
    const t = (await get("/api/reports/reorder")).body.data;
    const pad = t.rows.find((r: { sku: string }) => r.sku === "SP-1");
    expect(pad).toMatchObject({ supplier: "Acme Bearings", onHand: 2 });
    expect(pad.suggested).toBeGreaterThan(0);
    expect(pad.estimate).toBe(pad.suggested * 100);
    expect(t.facts[0].value).toBe(t.rows.length);
  });
});

describe("activity reports", () => {
  it("should add up what was used, taking undone issues off", async () => {
    await seed();
    const t = (await get(`/api/reports/consumption?${RECENT}`)).body.data;
    expect(t.rows.find((r: { sku: string }) => r.sku === "SP-2")).toMatchObject({ units: 1, value: 50, issues: 1 });
    expect(t.rows.find((r: { sku: string }) => r.sku === "SP-1")).toMatchObject({ units: 8, value: 800 });
    expect(t.facts[0].value).toBe(850);
    const byCategory = (await get(`/api/reports/consumption?${RECENT}&by=category`)).body.data;
    expect(byCategory.rows.map((r: { name: string }) => r.name)).toEqual(["Brakes", "Filters"]);
    expect(byCategory.columns.map((c: { key: string }) => c.key)).not.toContain("sku");
  });

  it("should leave out what was used outside the dates asked for", async () => {
    await seed();
    const t = (await get("/api/reports/consumption?period=custom&from=2020-01-01&to=2020-01-31")).body.data;
    expect(t.rows).toEqual([]);
    expect(t.period).toMatchObject({ from: "2020-01-01", to: "2020-01-31" });
  });

  it("should record every movement, filtered by kind, and say how many there are", async () => {
    await seed();
    const all = (await get(`/api/reports/movements?${RECENT}`)).body.data;
    expect(all.total).toBe(3);
    const issues = (await get(`/api/reports/movements?${RECENT}&type=issue`)).body.data;
    expect(issues.rows.map((r: { sku: string }) => r.sku).sort()).toEqual(["SP-1", "SP-2"]);
    expect(issues.rows[0].kind).toBe("Issued");
    expect(all.facts.map((f: { value: number }) => f.value)).toEqual([3, 1, 10]);
  });

  it("should show where an approved count differed from the system", async () => {
    await seed();
    await StockCount.create({
      _id: "CNT-001",
      name: "Class A",
      scope_type: "abc",
      scope_value: "A",
      status: "approved",
      approved_at: new Date(),
      accuracy_pct: 50,
      lines: [
        { sku: "SP-1", expected: 2, counted: 1, cost: 100 },
        { sku: "SP-2", expected: 19, counted: 19, cost: 50 },
      ],
    });
    const t = (await get(`/api/reports/count-variances?${RECENT}`)).body.data;
    expect(t.rows).toEqual([expect.objectContaining({ count: "CNT-001", sku: "SP-1", diff: -1, value: -100 })]);
    expect(t.facts[1].value).toBe(50);
  });
});

describe("buying reports", () => {
  async function order(id: string, supplier: string, over: Record<string, unknown>): Promise<void> {
    await PurchaseOrder.create({ _id: id, supplier_id: supplier, summary: "", lines: [{ sku: "SP-1", qty: 10, rate: 100, gst_rate: 18 }], created_by: undefined, ...over });
  }

  it("should list orders placed in the dates, without drafts, and total the spend without cancelled ones", async () => {
    const { supplier } = await seed();
    await order("PO-1", supplier, { stage: "ordered", ordered_at: ago(3), expected_on: ago(1) });
    await order("PO-2", supplier, { stage: "ordered", ordered_at: ago(2), cancelled_at: ago(1) });
    await order("PO-3", supplier, { stage: "draft" });
    await order("PO-4", supplier, { stage: "ordered", ordered_at: ago(900) });
    const t = (await get(`/api/reports/purchases?${RECENT}`)).body.data;
    expect(t.rows.map((r: { id: string }) => r.id).sort()).toEqual(["PO-1", "PO-2"]);
    expect(t.rows.find((r: { id: string }) => r.id === "PO-2").status).toBe("Cancelled");
    expect(t.facts[1].value).toBe(1180);
    expect(t.facts[2].value).toBe(1);
  });

  it("should score each vendor on spend, lateness and delivery time", async () => {
    const { supplier } = await seed();
    await order("PO-1", supplier, { stage: "received", ordered_at: ago(10), expected_on: ago(4), received_at: ago(5) });
    await order("PO-2", supplier, { stage: "received", ordered_at: ago(8), expected_on: ago(5), received_at: ago(2) });
    const t = (await get(`/api/reports/suppliers?${RECENT}`)).body.data;
    expect(t.rows).toEqual([expect.objectContaining({ supplier: "Acme Bearings", orders: 2, spend: 2360, onTime: 50, leadDays: 5.5 })]);
  });
});

describe("export", () => {
  it("should give a CSV with real numbers and no formula that a spreadsheet would run", async () => {
    await seed();
    await Part.updateOne({ _id: "SP-1" }, { $set: { name: "=HYPERLINK(\"x\")" } });
    const res = await get("/api/reports/valuation/export?format=csv");
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(/attachment; filename="stock-valuation-\d{4}-\d{2}-\d{2}\.csv"/);
    const text = res.text;
    expect(text.split("\r\n")[0]).toBe("Code,Part,Category,On hand,Average cost,Value");
    expect(text).toContain("'=HYPERLINK");
    expect(text).toContain("SP-2,Oil filter,Filters,19,50,950");
  });

  it("should give an Excel file whose numbers are numbers", async () => {
    await seed();
    const res = await call("get", "/api/reports/valuation/export?format=xlsx", await bearer("admin")).buffer(true).parse((r, cb) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => cb(null, Buffer.concat(parts)));
    });
    const wb = XLSX.read(res.body as Buffer);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1 });
    const header = rows.findIndex((r) => r[0] === "Code");
    expect(rows[header + 1]).toEqual(["SP-2", "Oil filter", "Filters", 19, 50, 950]);
    expect(rows.find((r) => r[0] === "Stock value")?.[1]).toBe(1350);
  });

  it("should give a PDF, and refuse a format that doesn't exist", async () => {
    await seed();
    const res = await call("get", `/api/reports/consumption/export?format=pdf&${RECENT}`, await bearer("admin")).buffer(true).parse((r, cb) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => cb(null, Buffer.concat(parts)));
    });
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    expect((await get("/api/reports/consumption/export?format=doc")).status).toBe(400);
  });
});

describe("date ranges", () => {
  const now = new Date(2026, 9, 15, 10);
  it("should read this month, last month, the quarter and the financial year", () => {
    expect(resolveRange({}, now)).toMatchObject({ from: new Date(2026, 9, 1), label: "This month" });
    expect(resolveRange({ period: "last-month" }, now)).toMatchObject({ from: new Date(2026, 8, 1), to: new Date(2026, 9, 1), label: "September 2026" });
    expect(resolveRange({ period: "quarter" }, now).from).toEqual(new Date(2026, 9, 1));
    expect(resolveRange({ period: "year" }, now)).toMatchObject({ from: new Date(2026, 3, 1), label: "Financial year 2026-27" });
    expect(resolveRange({ period: "year" }, new Date(2026, 1, 1)).from).toEqual(new Date(2025, 3, 1));
  });

  it("should include the whole of the last day of a custom range", () => {
    const r = resolveRange({ period: "custom", from: "2026-05-01", to: "2026-05-31" }, now);
    expect(r.to).toEqual(new Date(2026, 5, 1));
  });
});
