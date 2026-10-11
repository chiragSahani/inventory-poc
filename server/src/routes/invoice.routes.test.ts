import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { InvoiceDraft } from "../models/InvoiceDraft.js";
import { Part } from "../models/Part.js";
import { Setting } from "../models/Setting.js";
import { StockMove } from "../models/StockMove.js";
import { bearer, call, seedSupplier } from "../test/route-helpers.js";
import type { Role } from "../types/auth.types.js";

const userId = new Types.ObjectId();
const auth = async (role: Role): Promise<string> => `Bearer ${await signToken(userId.toHexString(), role)}`;
const get = async (path: string, role: Role = "admin"): Promise<request.Response> =>
  request(app).get(path).set("Authorization", await auth(role));
const post = async (path: string, body: object, role: Role = "admin"): Promise<request.Response> =>
  request(app).post(path).set("Authorization", await auth(role)).send(body);

async function draft(no: string, kind: "tax" | "proforma" | "unknown", extra: Record<string, unknown> = {}): Promise<string> {
  const doc = await InvoiceDraft.create({
    supplier_name: "Bosch India",
    supplier_name_lc: "bosch india",
    invoice_no: no,
    kind,
    lines: [{ description: "Brake pad", sku: null, qty: 4, rate: "250.00" }],
    total_before_tax: "1000.00",
    received_from: "app",
    ...extra,
  });
  return String(doc._id);
}

const numbers = (res: request.Response): string[] => res.body.data.map((i: { number: string }) => i.number);

describe("GET /api/invoices", () => {
  it("should filter by type, keep tab counts and say whether the mailbox is connected", async () => {
    await draft("T-1", "tax");
    await draft("U-1", "unknown");
    await draft("P-1", "proforma");
    await draft("T-0", "tax", { status: "posted" });
    await draft("X-1", "tax", { status: "rejected" });
    await Setting.create({ _id: "mailbox", value: { connected: true, last_checked_at: new Date("2026-10-04T10:00:00Z") } });

    expect(numbers(await get("/api/invoices?type=proforma")).sort()).toEqual(["P-1"]);
    expect(numbers(await get("/api/invoices?type=tax")).sort()).toEqual(["T-0", "T-1", "U-1"]);
    const review = await get("/api/invoices?status=to-review");
    expect(numbers(review).sort()).toEqual(["P-1", "T-1", "U-1"]);
    expect(review.body.meta.totals).toEqual({ "to-review": 3, tax: 3, proforma: 1, all: 4 });
    expect(review.body.meta.mailbox).toMatchObject({ connected: true, lastCheckedAt: "2026-10-04T10:00:00.000Z" });
    expect(review.body.data[0]).toMatchObject({ supplier: "Bosch India", items: 1, amount: 1000 });
  });

  it("should search supplier or number and keep mechanics and store out", async () => {
    await draft("T-77", "tax");
    expect(numbers(await get("/api/invoices?q=t-7"))).toEqual(["T-77"]);
    expect(numbers(await get("/api/invoices?supplier=Bosch%20India"))).toEqual(["T-77"]);
    expect((await get("/api/invoices", "store")).status).toBe(403);
  });
});

describe("POST /api/invoices/:id/apply", () => {
  it("should add a tax invoice to stock and mark the proforma it replaces", async () => {
    await Part.create({ _id: "SP-1", name: "Brake pad" });
    const proforma = await draft("P-1", "proforma");
    const tax = await draft("T-1", "tax");
    const detail = await get(`/api/invoices/${tax}`);
    expect(detail.body.data.proformas.map((p: { id: string }) => p.id)).toEqual([proforma]);

    const res = await post(`/api/invoices/${tax}/apply`, {
      lines: [{ description: "Brake pad", partId: "SP-1", qty: 4, rate: 250 }],
      replaces: proforma,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.message).toBe("1 item added to stock.");
    expect(res.body.data.invoice.status).toBe("added");
    expect((await StockMove.find({ sku: "SP-1" })).map((m) => m.qty)).toEqual([4]);
    const replaced = await get(`/api/invoices/${proforma}`);
    expect(replaced.body.data).toMatchObject({ status: "replaced", replacedBy: { id: tax, number: "T-1" } });
  });

  it("should need a part on every tax line, but save a proforma as it is without touching stock", async () => {
    const tax = await draft("T-1", "tax");
    const unmatched = await post(`/api/invoices/${tax}/apply`, { lines: [{ description: "X", partId: null, qty: 1, rate: null }] });
    expect(unmatched.status).toBe(409);

    const proforma = await draft("P-1", "proforma");
    const saved = await post(`/api/invoices/${proforma}/apply`, { lines: [{ description: "X", partId: null, qty: 2, rate: 10 }] });
    expect(saved.body.data.invoice).toMatchObject({ status: "saved", amount: 20 });
    expect(await StockMove.countDocuments()).toBe(0);
    expect((await post(`/api/invoices/${proforma}/apply`, { lines: [] }, "manager")).status).toBe(403);
  });
});

describe("POST /api/invoices/upload", () => {
  it("should keep the file, create an invoice to review and refuse files that are not PDFs or photos", async () => {
    const pdf = Buffer.from("%PDF-1.7\n%test\n");
    const res = await request(app)
      .post("/api/invoices/upload")
      .set("Authorization", await auth("manager"))
      .field("supplier", "Bosch India")
      .field("invoiceNo", "T-9")
      .field("type", "tax")
      .attach("file", pdf, "t9.pdf");
    expect(res.status).toBe(201);
    const file = await get(`/api/invoices/${res.body.data.id}/file`);
    expect(file.headers["content-type"]).toContain("application/pdf");
    expect((await get(`/api/invoices/${res.body.data.id}`)).body.data).toMatchObject({ status: "to-review", items: 0, file: { type: "application/pdf" } });

    const bad = await request(app)
      .post("/api/invoices/upload")
      .set("Authorization", await auth("admin"))
      .field("supplier", "Bosch India")
      .field("invoiceNo", "T-10")
      .field("type", "tax")
      .attach("file", Buffer.from("<html>"), "evil.pdf");
    expect(bad.body.error.code).toBe("UNSUPPORTED_FILE");
  });
});

describe("review: amounts, suggestions, mismatch flags and the purchase order link", () => {
  async function order(sku: string, qty: number, extra: Record<string, unknown> = {}): Promise<string> {
    const sid = await seedSupplier("Bosch India");
    const res = await call("post", "/api/purchase-orders", await bearer("admin"), { supplierId: sid, lines: [{ sku, qty, rate: 250 }], ...extra });
    const id = res.body.data.id as string;
    await call("post", `/api/purchase-orders/${id}/send`, await bearer("admin"), {});
    return id;
  }

  it("should work out taxable value, GST and total per line, and guess the part for an unmatched line", async () => {
    await Part.create({ _id: "SP-1", name: "Brake pad set, front", part_no: "BP-2210" });
    const id = await draft("T-1", "tax", { lines: [{ description: "BP2210 pad kit", sku: null, qty: 4, rate: "250.00", gst_rate: 18, hsn: "8708" }] });
    const line = (await get(`/api/invoices/${id}`)).body.data.lines[0];
    expect(line).toMatchObject({ taxable: 1000, gst: 180, total: 1180, hsn: "8708", gstRate: 18, suggestion: { partId: "SP-1", confidence: 95 } });
    expect((await get(`/api/invoices/${id}`)).body.data.totals).toEqual({ taxable: 1000, gst: 180, total: 1180 });
  });

  it("should flag a quantity that differs from the order and a rate more than 10% off the last cost", async () => {
    await Part.create({ _id: "SP-1", name: "Brake pad", price: "250.00" });
    const po = await order("SP-1", 4);
    const id = await draft("T-1", "tax");
    const res = await post(`/api/invoices/${id}/check`, { poIds: [po], lines: [{ description: "Brake pad", partId: "SP-1", qty: 6, rate: 300 }] });
    expect(res.body.data.flags.map((f: { kind: string }) => f.kind)).toEqual(["qty-vs-po", "rate-vs-cost"]);
    expect((await post(`/api/invoices/${id}/check`, { lines: [{ description: "Brake pad", partId: "SP-1", qty: 6, rate: 260 }] })).body.data.flags).toEqual([]);
  });

  it("should offer the supplier's open orders, and save a proforma linked to one without moving stock", async () => {
    await Part.create({ _id: "SP-1", name: "Brake pad" });
    const po = await order("SP-1", 4);
    const id = await draft("P-9", "proforma");
    expect((await get(`/api/invoices/${id}`)).body.data.orders.map((o: { id: string }) => o.id)).toEqual([po]);
    const saved = await post(`/api/invoices/${id}/apply`, { poIds: [po], lines: [{ description: "Brake pad", partId: "SP-1", qty: 4, rate: 250, gstRate: 18 }] });
    expect(saved.status).toBe(200);
    expect(saved.body.data.invoice).toMatchObject({ status: "saved", poIds: [po] });
    expect(await StockMove.countDocuments({ sku: "SP-1" })).toBe(0);
    expect((await get(`/api/invoices?po=${po}`)).body.data.map((i: { id: string }) => i.id)).toEqual([id]);
    expect((await post(`/api/invoices/${id}/apply`, { poIds: ["PO-999"], lines: [{ description: "x", partId: null, qty: 1, rate: null }] })).status).toBe(404);
  });

  it("should confirm what was already scanned against the order instead of adding it again, and cost it", async () => {
    await Part.create({ _id: "SP-1", name: "Brake pad" });
    const po = await order("SP-1", 4);
    const token = await bearer("manager");
    await call("post", "/api/parts/SP-1/moves", await bearer("admin"), { type: "receive", qty: 3, ref: po });
    const id = await draft("T-1", "tax");
    const res = await post(`/api/invoices/${id}/apply`, { poIds: [po], lines: [{ description: "Brake pad", partId: "SP-1", qty: 4, rate: 250 }] });
    expect(res.status).toBe(200);
    const moves = await StockMove.find({ sku: "SP-1" }).sort({ created_at: 1 });
    expect(moves.map((m) => m.qty)).toEqual([3, 1]);
    expect(moves.map((m) => Number(m.unit_cost?.toString()))).toEqual([250, 250]);
    expect((await call("get", `/api/purchase-orders/${po}`, token)).body.data.status).toBe("received");
  });

  it("should cover several orders with one invoice: flags add them up, scanned stock from each is confirmed, and every order is received", async () => {
    await Part.create({ _id: "SP-1", name: "Brake pad" });
    const first = await order("SP-1", 4);
    const second = await order("SP-1", 2);
    const token = await bearer("manager");
    await call("post", "/api/parts/SP-1/moves", await bearer("admin"), { type: "receive", qty: 4, ref: first });
    const id = await draft("T-1", "tax");
    const lines = [{ description: "Brake pad", partId: "SP-1", qty: 6, rate: 250 }];
    expect((await post(`/api/invoices/${id}/check`, { poIds: [first, second], lines })).body.data.flags).toEqual([]);
    expect((await post(`/api/invoices/${id}/check`, { poIds: [first], lines })).body.data.flags[0].kind).toBe("qty-vs-po");
    const res = await post(`/api/invoices/${id}/apply`, { poIds: [first, second], lines });
    expect(res.status).toBe(200);
    expect(res.body.data.invoice.poIds).toEqual([first, second]);
    expect((await StockMove.find({ sku: "SP-1" }).sort({ created_at: 1 })).map((m) => m.qty)).toEqual([4, 2]);
    for (const po of [first, second]) expect((await call("get", `/api/purchase-orders/${po}`, token)).body.data.status).toBe("received");
    expect((await get(`/api/invoices?po=${second}`)).body.data.map((i: { id: string }) => i.id)).toEqual([id]);
  });

  it("should suggest parts for descriptions", async () => {
    await Part.create({ _id: "SP-2", name: "Oil filter" });
    const res = await post("/api/invoices/suggest", { descriptions: ["Oil filter element", "Zebra"] });
    expect(res.body.data[0]).toMatchObject({ partId: "SP-2" });
    expect(res.body.data[1]).toBeNull();
  });
});

describe("what a part last cost, for the rate check", () => {
  it("should fall back to the average received cost, then to the latest order's rate, when the part has no price", async () => {
    await Part.create([{ _id: "SP-A", name: "Pad" }, { _id: "SP-B", name: "Filter" }]);
    await StockMove.create({ sku: "SP-A", qty: 10, type: "receive", unit_cost: "200.00" });
    const sid = await seedSupplier("Bosch India");
    await call("post", "/api/purchase-orders", await bearer("admin"), { supplierId: sid, lines: [{ sku: "SP-B", qty: 2, rate: 100 }] });
    const id = await draft("T-1", "tax");
    const lines = [{ description: "Pad", partId: "SP-A", qty: 1, rate: 300 }, { description: "Filter", partId: "SP-B", qty: 1, rate: 120 }];
    const flags = (await post(`/api/invoices/${id}/check`, { lines })).body.data.flags;
    expect(flags.map((f: { line: number }) => f.line)).toEqual([0, 1]);
    expect(flags[0].message).toContain("up 50%");
    expect(flags[1].message).toContain("up 20%");
  });

  it("should remember how a line was described once it is matched by hand, and offer it next time", async () => {
    await Part.create({ _id: "SP-2", name: "Oil filter" });
    const id = await draft("T-1", "tax");
    await post(`/api/invoices/${id}/apply`, { lines: [{ description: "Mahle OX-188 ctg", partId: "SP-2", qty: 1, rate: 100 }] });
    const res = await post("/api/invoices/suggest", { descriptions: ["Mahle OX-188 ctg"] });
    expect(res.body.data[0]).toEqual({ partId: "SP-2", name: "Oil filter", confidence: 98 });
  });
});
