import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { bearer, call, seedPart, seedSupplier } from "../test/route-helpers.js";

async function draft(extra: Record<string, unknown> = {}): Promise<{ id: string; sid: string }> {
  const sid = await seedSupplier("Bosch India");
  await seedPart("P-1");
  await seedPart("P-2");
  const res = await call("post", "/api/purchase-orders", await bearer("admin"), {
    supplierId: sid,
    lines: [
      { sku: "P-1", qty: 4, rate: 250, gstRate: 18 },
      { sku: "P-2", qty: 2, rate: 100 },
    ],
    ...extra,
  });
  expect(res.status).toBe(201);
  return { id: res.body.data.id as string, sid };
}

const as = async (role: "admin" | "manager" | "store"): Promise<string> => bearer(role);
const act = async (id: string, action: string, body?: object, role: "admin" | "manager" | "store" = "manager") =>
  call("post", `/api/purchase-orders/${id}/${action}`, await as(role), body ?? {});

describe("a purchase order from draft to received", () => {
  it("should show names, rates and totals on a draft", async () => {
    const { id } = await draft({ notes: "Deliver to gate 2" });
    const res = await call("get", `/api/purchase-orders/${id}`, await as("admin"));
    expect(res.body.data).toMatchObject({
      status: "draft",
      supplierName: "Bosch India",
      overdue: false,
      notes: "Deliver to gate 2",
      totals: { subtotal: 1200, gst: 180, total: 1380 },
    });
    expect(res.body.data.lines[0]).toMatchObject({ sku: "P-1", name: "Part P-1", qty: 4, rate: 250, gstRate: 18, receivedQty: 0 });
  });

  it("should create a draft when the form leaves the date and notes empty", async () => {
    const { id } = await draft({ expectedOn: null, notes: null });
    const res = await call("get", `/api/purchase-orders/${id}`, await as("admin"));
    expect(res.body.data.status).toBe("draft");
    expect(res.body.data.expectedOn ?? null).toBeNull();
    expect(res.body.data.notes ?? null).toBeNull();
  });

  it("should let a draft be changed but not a sent order", async () => {
    const { id } = await draft();
    const edit = await call("patch", `/api/purchase-orders/${id}`, await as("admin"), { lines: [{ sku: "P-1", qty: 9, rate: 300 }], expectedOn: "2026-12-01" });
    expect(edit.body.data).toMatchObject({ expectedOn: "2026-12-01", totals: { subtotal: 2700 } });
    expect((await act(id, "send")).body.data).toMatchObject({ status: "sent", expectedOn: "2026-12-01" });
    const again = await call("patch", `/api/purchase-orders/${id}`, await as("admin"), { lines: [{ sku: "P-1", qty: 1 }] });
    expect(again.status).toBe(409);
  });

  it("should set the expected date from the vendor's lead time when sent without one", async () => {
    const { id } = await draft();
    const sent = await act(id, "send");
    expect(sent.body.data.expectedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await act(id, "send")).status).toBe(409);
  });

  it("should track partial receipts per line, move stock, and finish when everything has arrived", async () => {
    const { id } = await draft();
    await act(id, "send");
    const part = await act(id, "receive", { lines: [{ sku: "P-1", qty: 3 }] }, "store");
    expect(part.status).toBe(200);
    expect(part.body.data.status).toBe("partly");
    expect(part.body.data.lines.find((l: { sku: string }) => l.sku === "P-1").receivedQty).toBe(3);
    expect(await StockMove.countDocuments({ sku: "P-1", type: "receive", ref: id })).toBe(1);

    const done = await act(id, "receive", { lines: [{ sku: "P-1", qty: 1 }, { sku: "P-2", qty: 2 }] }, "store");
    expect(done.body.data.status).toBe("received");
    expect(done.body.data.receivedAt).toBeDefined();
    expect((await act(id, "receive", { lines: [{ sku: "P-1", qty: 1 }] }, "store")).status).toBe(409);
  });

  it("should count a receive made on the Scan screen against the order, and reopen it when that is undone", async () => {
    const { id } = await draft({ expectedOn: "2026-12-01" });
    await act(id, "send");
    const token = await as("admin");
    for (const [sku, qty] of [["P-1", 4], ["P-2", 1]] as const) {
      const move = await call("post", `/api/parts/${sku}/moves`, token, { type: "receive", qty, ref: id });
      expect(move.status).toBe(201);
    }
    expect((await call("get", `/api/purchase-orders/${id}`, token)).body.data.status).toBe("partly");
    const last = await call("post", "/api/parts/P-2/moves", token, { type: "receive", qty: 1, ref: id });
    expect((await call("get", `/api/purchase-orders/${id}`, token)).body.data.status).toBe("received");
    const undo = await call("post", `/api/parts/P-2/moves/${last.body.data.id}/undo`, token, {});
    expect(undo.status).toBe(200);
    const after = (await call("get", `/api/purchase-orders/${id}`, token)).body.data;
    expect(after.status).toBe("partly");
    expect(after.lines.find((l: { sku: string }) => l.sku === "P-2").receivedQty).toBe(1);
  });

  it("should refuse a part that is not on the order", async () => {
    const { id } = await draft();
    await act(id, "send");
    await seedPart("P-9");
    expect((await act(id, "receive", { lines: [{ sku: "P-9", qty: 1 }] }, "store")).status).toBe(400);
  });

  it("should cancel an order nothing has arrived on, and close one that is partly received", async () => {
    const a = await draft();
    expect((await act(a.id, "cancel")).body.data.status).toBe("cancelled");
    expect((await act(a.id, "send")).status).toBe(409);

    const b = await draft();
    await act(b.id, "send");
    await act(b.id, "receive", { lines: [{ sku: "P-1", qty: 1 }] }, "store");
    expect((await act(b.id, "cancel")).status).toBe(409);
    expect((await act(b.id, "close")).body.data.status).toBe("received");
  });
});

describe("the list", () => {
  it("should filter by status, count each tab, find overdue orders and search by vendor", async () => {
    const one = await draft();
    const two = await draft();
    await act(two.id, "send", { expectedOn: "2020-01-01" });
    const list = async (q: string) => call("get", `/api/purchase-orders?${q}`, await as("store"));

    const overdue = await list("status=overdue");
    expect(overdue.body.data.map((p: { id: string }) => p.id)).toEqual([two.id]);
    expect(overdue.body.data[0].overdue).toBe(true);
    expect((await list("status=draft")).body.data.map((p: { id: string }) => p.id)).toEqual([one.id]);
    expect((await list("")).body.meta.totals).toMatchObject({ all: 2, draft: 1, sent: 1, overdue: 1, received: 0 });
    expect((await list("q=bosch")).body.data).toHaveLength(2);
    expect((await list("q=nobody")).body.data).toHaveLength(0);
  });
});

describe("sharing", () => {
  it("should give the order as WhatsApp text and as a PDF", async () => {
    const { id } = await draft({ expectedOn: "2026-12-01" });
    const text = await call("get", `/api/purchase-orders/${id}/share?format=text`, await as("admin"));
    expect(text.body.data.text).toContain(`Purchase order ${id}`);
    expect(text.body.data.text).toContain("Bosch India");
    expect(text.body.data.text).toContain("Part P-1 (P-1): 4");
    const pdf = await call("get", `/api/purchase-orders/${id}/share?format=pdf`, await as("admin")).buffer(true).parse((res, cb) => {
      const parts: Buffer[] = [];
      res.on("data", (c: Buffer) => parts.push(c));
      res.on("end", () => cb(null, Buffer.concat(parts)));
    });
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
  });
});

describe("from Low stock", () => {
  it("should make one draft per vendor, fill in cost and GST, and move the parts to Ordered", async () => {
    const a = await seedSupplier("Bosch India");
    const b = await seedSupplier("Gates");
    await Part.create([
      { _id: "L-1", name: "Pad", supplier_id: a, price: "250.00", gst_rate: 18, min_stock: 5 },
      { _id: "L-2", name: "Belt", supplier_ids: [b], min_stock: 5 },
      { _id: "L-3", name: "Filter", min_stock: 5 },
    ]);
    const token = await as("admin");
    const items = [{ partId: "L-1", qty: 6 }, { partId: "L-2", qty: 3 }];
    const res = await call("post", "/api/purchase-orders/from-low-stock", token, { items });
    expect(res.status).toBe(201);
    expect(res.body.data).toHaveLength(2);
    const bosch = res.body.data.find((o: { supplierName: string }) => o.supplierName === "Bosch India");
    expect(bosch.lines[0]).toMatchObject({ sku: "L-1", qty: 6, rate: 250, gstRate: 18 });
    expect(bosch.status).toBe("draft");
    const ordered = await call("get", "/api/low-stock?status=ordered", token);
    expect(ordered.body.data.map((i: { partId: string }) => i.partId).sort()).toEqual(["L-1", "L-2"]);
  });

  it("should say which parts need a vendor, and accept one picked for them", async () => {
    await Part.create({ _id: "L-3", name: "Filter", min_stock: 5 });
    const sid = await seedSupplier("Gates");
    const token = await as("admin");
    const no = await call("post", "/api/purchase-orders/from-low-stock", token, { items: [{ partId: "L-3", qty: 2 }] });
    expect(no.status).toBe(400);
    expect(no.body.error.message).toContain("Filter");
    const yes = await call("post", "/api/purchase-orders/from-low-stock", token, { items: [{ partId: "L-3", qty: 2, supplierId: sid }] });
    expect(yes.status).toBe(201);
  });
});

describe("roles", () => {
  it("should keep a storekeeper to receiving and reading", async () => {
    const { id } = await draft();
    expect((await act(id, "send", {}, "store")).status).toBe(403);
    expect((await act(id, "cancel", {}, "store")).status).toBe(403);
    expect((await call("patch", `/api/purchase-orders/${id}`, await as("store"), { lines: [{ sku: "P-1", qty: 1 }] })).status).toBe(403);
    expect((await call("post", "/api/purchase-orders/from-low-stock", await as("store"), { items: [{ partId: "P-1", qty: 1 }] })).status).toBe(403);
  });
});

describe("vendor overview", () => {
  it("should show stats, parts with supplier part numbers, orders and contact details", async () => {
    const { id, sid } = await draft();
    await Part.updateOne({ _id: "P-1" }, { $set: { supplier_id: sid, supplier_part_no: "B-100", price: "250.00" } });
    await act(id, "send", { expectedOn: "2030-01-01" });
    const token = await as("admin");
    await call("patch", `/api/suppliers/${sid}`, token, { contactName: "Ravi", email: "ravi@bosch.example", paymentTerms: "30 days" });
    const res = await call("get", `/api/suppliers/${sid}/overview`, token);
    expect(res.status).toBe(200);
    expect(res.body.data.supplier).toMatchObject({ name: "Bosch India", contactName: "Ravi", email: "ravi@bosch.example", paymentTerms: "30 days" });
    expect(res.body.data.stats).toMatchObject({ openOrders: 1, spendThisYear: 1380 });
    expect(res.body.data.parts).toEqual([{ sku: "P-1", name: "Part P-1", supplierPartNo: "B-100", lastCost: 250 }]);
    expect(res.body.data.orders[0]).toMatchObject({ id, status: "sent" });
    const list = await call("get", "/api/suppliers", token);
    expect(list.body.data[0].stats).toMatchObject({ openOrders: 1 });
  });
});
