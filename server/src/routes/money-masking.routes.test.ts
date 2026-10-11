import { beforeEach, describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import { bearer, call, seedSupplier, supplierBearer } from "../test/route-helpers.js";
import type { Role } from "../types/auth.types.js";

const MONEY = [
  "price", "priceAt", "priceSource", "cost", "avgCost", "lastCost", "unitCost", "rate", "amount", "subtotal",
  "taxable", "gst", "totalBeforeTax", "stockValue", "deadStockValue", "valueByCategory", "annualValue",
  "valueDelta", "finalValue", "spend", "spendThisYear", "consumption", "byCategory", "totals", "value",
];

function keysOf(node: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(node)) node.forEach((n) => keysOf(n, out));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}

const moneyIn = (body: { data: unknown }): string[] => MONEY.filter((k) => keysOf(body.data).has(k));

let sid: string;
let poId: string;
let draftId: string;

async function as(role: Role, path: string): Promise<{ status: number; body: { data: unknown } }> {
  return call("get", path, await bearer(role));
}

beforeEach(async () => {
  sid = await seedSupplier("Acme");
  await Part.create({ _id: "SP-1", name: "Bearing", price: "100.00", price_source: "Entered", gst_rate: 18, min_stock: 5, supplier_id: sid, category: "Brakes" });
  await StockMove.create({ sku: "SP-1", qty: 3, type: "opening", unit_cost: "80.00" });
  const po = await call("post", "/api/purchase-orders", await bearer("admin"), { supplierId: sid, lines: [{ sku: "SP-1", qty: 2, rate: 100, gstRate: 18 }] });
  poId = po.body.data.id as string;
  const d = await call("post", "/api/invoice-drafts", await bearer("admin"), {
    supplierName: "Acme",
    invoiceNo: "INV-1",
    lines: [{ description: "Bearing", sku: "SP-1", qty: 2, rate: 100 }],
  });
  draftId = d.body.data.draft.id as string;
  await call("post", "/api/insights/run", await bearer("admin"), {});
});

const READS: string[] = [
  "/api/parts/SP-1",
  "/api/parts",
  "/api/parts/SP-1/moves",
  "/api/purchase-orders/:po",
  "/api/purchase-orders",
  "/api/invoice-drafts/:draft",
  "/api/invoice-drafts",
  "/api/invoices/:draft",
  "/api/invoices",
  "/api/invoices/part-options",
  "/api/low-stock",
  "/api/suppliers/:sid/overview",
  "/api/suppliers",
  "/api/insights/parts/SP-1",
  "/api/insights/summary",
  "/api/insights/dashboard",
];

const REPORTS = ["consumption", "dead-slow", "reorder", "abc", "suppliers", "count-variances", "movements"];
const fill = (path: string): string => path.replace(":po", poId).replace(":draft", draftId).replace(":sid", sid);

interface Table {
  columns: { key: string; type: string }[];
  rows: Record<string, unknown>[];
  totals?: Record<string, unknown>;
  facts: { type: string }[];
  chart?: { unit: string };
}

describe("money masking on reads", () => {
  const moneyPaths = READS.filter((p) => !["/api/parts/SP-1/moves", "/api/low-stock", "/api/invoices/part-options"].includes(p));

  it.each(moneyPaths)("should include money for the owner on %s", async (path) => {
    const res = await as("admin", fill(path));
    expect(res.status).toBe(200);
    expect(moneyIn(res.body).length).toBeGreaterThan(0);
  });

  it.each(READS.flatMap((p) => (["manager", "store"] as const).map((r) => [p, r] as const)))(
    "should leave money out of %s for %s",
    async (path, role) => {
      const res = await as(role, fill(path));
      if (res.status === 403) return;
      expect(res.status).toBe(200);
      expect(moneyIn(res.body)).toEqual([]);
    },
  );

  it.each(REPORTS)("should leave money columns, facts and charts out of the %s report for a manager but keep them for the owner", async (id) => {
    const owner = (await as("admin", `/api/reports/${id}`)).body.data as Table;
    const mgr = (await as("manager", `/api/reports/${id}`)).body.data as Table;
        expect(mgr.columns.filter((c) => c.type === "money")).toEqual([]);
    expect(mgr.facts.filter((f) => f.type === "money")).toEqual([]);
    expect(mgr.chart?.unit).not.toBe("money");
    const dropped = owner.columns.filter((c) => c.type === "money").map((c) => c.key);
    for (const row of [...mgr.rows, ...(mgr.totals ? [mgr.totals] : [])]) for (const k of dropped) expect(row).not.toHaveProperty(k);
  });

  it("should keep percentages and quantities that are not money", async () => {
    const po = (await as("manager", `/api/purchase-orders/${poId}`)).body.data as { lines: { qty: number; gstRate: number }[] };
    expect(po.lines[0]).toMatchObject({ qty: 2, gstRate: 18 });
    const list = (await as("store", "/api/parts")).body.data as { total: number; items: { onHand: number }[] };
    expect(list.total).toBe(1);
    expect(list.items[0].onHand).toBe(3);
  });

  it("should show a manager only operational numbers on both dashboards", async () => {
    const insights = (await as("manager", "/api/insights/dashboard")).body.data as { kpis: Record<string, unknown> };
    expect(Object.keys(insights.kpis).sort()).toEqual(["requests", "toReorder"]);
    const summary = (await as("manager", "/api/dashboard/summary")).body.data as Record<string, unknown>;
    expect(summary.pendingRequests).toBe(0);
    expect(moneyIn({ data: summary })).toEqual([]);
  });

  it("should still show a supplier the prices on its own order", async () => {
    await call("post", `/api/purchase-orders/${poId}/approve`, await bearer("admin"));
    const res = await call("get", `/api/purchase-orders/${poId}`, await supplierBearer(sid));
    expect(res.status).toBe(200);
    expect((res.body.data as { lines: { rate: number }[] }).lines[0].rate).toBe(100);
  });
});

describe("money in files", () => {
  it("should leave the value column out of the stock count CSV for a manager", async () => {
    const mk = await call("post", "/api/stock-counts", await bearer("manager"), { scope: { type: "category", value: "Brakes" } });
    const id = mk.body.data.id as string;
    const admin = await call("get", `/api/stock-counts/${id}/export.csv`, await bearer("admin"));
    const manager = await call("get", `/api/stock-counts/${id}/export.csv`, await bearer("manager"));
    expect(admin.text.split("\r\n")[0]).toContain("Value of difference");
    expect(manager.text.split("\r\n")[0]).toBe("Code,Part,Rack,Bin,Expected,Counted,Difference");
  });

  it("should give a manager the movements export without a unit cost column", async () => {
    const res = await call("get", "/api/reports/movements/export?format=csv", await bearer("manager"));
    expect(res.status).toBe(200);
    expect(res.text).not.toMatch(/Unit cost/);
  });

  it.each(["valuation", "purchases"])("should return 403 on the %s report for a manager and hide it from the list", async (id) => {
    expect((await as("manager", `/api/reports/${id}`)).status).toBe(403);
    expect((await call("get", `/api/reports/${id}/export?format=csv`, await bearer("manager"))).status).toBe(403);
    expect((await as("admin", `/api/reports/${id}`)).status).toBe(200);
    const ids = (id: Role) => as(id, "/api/reports").then((r) => (r.body.data as { id: string }[]).map((x) => x.id));
    expect(await ids("manager")).not.toContain(id);
    expect(await ids("admin")).toContain(id);
  });

  it.each(["manager", "store"] as const)("should return 403 on the PO share for %s", async (role) => {
    expect((await as(role, `/api/purchase-orders/${poId}/share?format=text`)).status).toBe(403);
  });

  it("should return 403 on the invoice file for a manager", async () => {
    expect((await as("manager", `/api/invoices/${draftId}/file`)).status).toBe(403);
  });
});

describe("money on writes", () => {
  it("should ignore a price a manager sends when creating a part", async () => {
    const res = await call("post", "/api/parts", await bearer("manager"), { name: "Belt", sku: "SP-9", price: 50 });
    expect(res.status).toBe(201);
    expect((await Part.findById("SP-9").lean())?.price).toBeUndefined();
  });

  it("should not change or clear the price when a manager patches a part with one", async () => {
    const res = await call("patch", "/api/parts/SP-1", await bearer("manager"), { price: 1, name: "Bearing 2" });
    expect(res.status).toBe(200);
    const stored = await Part.findById("SP-1").lean();
    expect(stored?.name).toBe("Bearing 2");
    expect(stored?.price?.toString()).toBe("100.00");
  });

  it("should let the owner change the price", async () => {
    await call("patch", "/api/parts/SP-1", await bearer("admin"), { price: 120 });
    expect((await Part.findById("SP-1").lean())?.price?.toString()).toBe("120.00");
  });

  it("should drop the rate a storekeeper sends on a new purchase order", async () => {
    const res = await call("post", "/api/purchase-orders", await bearer("store"), { supplierId: sid, lines: [{ sku: "SP-1", qty: 1, rate: 5 }] });
    expect(res.status).toBe(201);
    const stored = await PurchaseOrder.findById(res.body.data.id).lean();
    expect(stored?.lines[0].rate).toBeUndefined();
  });

  it("should keep the existing rate when a manager edits the lines of a draft order", async () => {
    const res = await call("patch", `/api/purchase-orders/${poId}`, await bearer("manager"), { lines: [{ sku: "SP-1", qty: 7, rate: 1 }] });
    expect(res.status).toBe(200);
    const stored = await PurchaseOrder.findById(poId).lean();
    expect(stored?.lines[0]).toMatchObject({ qty: 7, rate: 100 });
  });
});

describe("storekeeper cannot edit", () => {
  it.each([
    ["/api/dashboard/summary"],
    ["/api/insights/summary"],
    ["/api/insights/dashboard"],
  ])("should return 403 on GET %s for a storekeeper", async (path) => {
    expect((await as("store", path)).status).toBe(403);
  });

  it("should return 403 when a storekeeper patches a part, an order or a draft line", async () => {
    const store = await bearer("store");
    expect((await call("patch", "/api/parts/SP-1", store, { name: "x" })).status).toBe(403);
    expect((await call("patch", `/api/purchase-orders/${poId}`, store, { lines: [{ sku: "SP-1", qty: 1 }] })).status).toBe(403);
    expect((await call("patch", `/api/invoice-drafts/${draftId}/lines/0`, store, { sku: "SP-1" })).status).toBe(403);
  });
});
