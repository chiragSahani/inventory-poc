import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { InvoiceDraft } from "../models/InvoiceDraft.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import type { DraftLineInput } from "../types/invoice-draft.types.js";
import {
  createInvoiceDraft,
  rejectInvoiceDraft,
} from "./invoice-draft.service.js";
import { postInvoice } from "./invoice-posting.service.js";
import { partCost } from "./stock.service.js";

const uid = (): string => new Types.ObjectId().toHexString();
const SUPPLIER = uid();

async function seedParts(...skus: string[]): Promise<void> {
  await Part.create(skus.map((sku) => ({ _id: sku, name: `Part ${sku}` })));
}

async function draft(
  lines: DraftLineInput[],
  opts: { no?: string; name?: string; poId?: string } = {},
): Promise<string> {
  const res = await createInvoiceDraft({
    supplierName: opts.name ?? "Acme Tools",
    invoiceNo: opts.no ?? "INV-1",
    poId: opts.poId,
    lines,
    receivedFrom: "app",
  });
  return res.draft.id;
}

async function seedPo(
  stage: "draft" | "ordered" | "transit" | "received",
  extra: Record<string, unknown> = {},
): Promise<string> {
  await PurchaseOrder.create({
    _id: "PO-001",
    supplier_id: SUPPLIER,
    lines: [{ sku: "P-1", qty: 1 }],
    stage,
    ...extra,
  });
  return "PO-001";
}

const post = (id: string, userId = uid()) => postInvoice({ id, userId });
const moves = () => StockMove.find({ type: "receive" });

describe("postInvoice", () => {
  it("should insert receive moves and set prices when posting a matched draft", async () => {
    await seedParts("P-1", "P-2");
    const userId = uid();
    const id = await draft([
      { description: "Bearing", sku: "P-1", qty: 10, rate: 20 },
      { description: "Belt", sku: "P-2", qty: 5, rate: 12.5 },
    ]);
    const res = await post(id, userId);
    expect(res).toMatchObject({
      status: "posted",
      outcome: "posted",
      units: 15,
      message: "Posted: 15 units into stock.",
    });
    const rows = await StockMove.find({ sku: "P-1" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ qty: 10, type: "receive" });
    expect(rows[0].ref).toBe("Acme Tools · INV-1");
    expect(rows[0].by_user?.toString()).toBe(userId);
    expect(Number(rows[0].unit_cost?.toString())).toBe(20);
    const part = await Part.findById("P-2");
    expect(Number(part?.price?.toString())).toBe(12.5);
    expect(part?.price_source).toBe("Invoice");
    expect(part?.price_at).toBeInstanceOf(Date);
    const stored = await InvoiceDraft.findById(id);
    expect(stored?.status).toBe("posted");
    expect(stored?.posted_at).toBeInstanceOf(Date);
  });

  it("should return already_posted and change nothing when posting twice", async () => {
    await seedParts("P-1");
    const id = await draft([{ description: "B", sku: "P-1", qty: 4, rate: 9 }]);
    await post(id);
    const before = await Part.findById("P-1");
    const again = await post(id);
    expect(again.outcome).toBe("already_posted");
    expect(again.message).toBe(
      "Invoice INV-1 is already posted. Nothing changed.",
    );
    expect(await moves()).toHaveLength(1);
    const after = await Part.findById("P-1");
    expect(after?.price_at?.getTime()).toBe(before?.price_at?.getTime());
  });

  it("should write exactly one set of moves when five posts race", async () => {
    await seedParts("P-1");
    const id = await draft([
      { description: "B", sku: "P-1", qty: 4, rate: 9 },
      { description: "B2", sku: "P-1", qty: 1, rate: 9 },
    ]);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => post(id)),
    );
    expect(results.filter((r) => r.outcome === "posted")).toHaveLength(1);
    expect(results.filter((r) => r.outcome === "already_posted")).toHaveLength(
      4,
    );
    expect(await moves()).toHaveLength(2);
  });

  it("should reject with UNMATCHED_LINES and change nothing when a line has no part", async () => {
    await seedParts("P-1");
    await Part.updateOne({ _id: "P-1" }, { $set: { price: "5.00" } });
    const poId = await seedPo("ordered");
    const id = await draft(
      [
        { description: "Bearing", sku: "P-1", qty: 2, rate: 20 },
        { description: "Mystery", qty: 1, rate: 3 },
      ],
      { poId },
    );
    await expect(post(id)).rejects.toMatchObject({
      code: "UNMATCHED_LINES",
      status: 409,
      message: 'Line "Mystery" is not matched to a part yet.',
    });
    expect(await moves()).toHaveLength(0);
    expect(Number((await Part.findById("P-1"))?.price?.toString())).toBe(5);
    expect((await InvoiceDraft.findById(id))?.status).toBe("staged");
    expect((await PurchaseOrder.findById(poId))?.stage).toBe("ordered");
  });

  it("should mark a same-number draft as duplicate when created after a staged one", async () => {
    await seedParts("P-1");
    const line = { description: "B", sku: "P-1", qty: 1, rate: 1 };
    const first = await draft([line], { name: "Acme Tools" });
    const res = await createInvoiceDraft({
      supplierName: "  ACME   tools ",
      invoiceNo: "INV-1",
      lines: [line],
      receivedFrom: "app",
    });
    expect(res.draft.status).toBe("duplicate");
    expect(res.message).toBe(
      "Invoice INV-1 from ACME   tools was already received. Marked as a duplicate.",
    );
    await expect(post(res.draft.id)).rejects.toMatchObject({
      code: "INVOICE_NOT_STAGED",
      status: 409,
    });
    await rejectInvoiceDraft(first);
    const third = await draft([line]);
    expect((await InvoiceDraft.findById(third))?.status).toBe("staged");
  });

  it("should reject the second post with INVOICE_DUPLICATE when the key is already posted", async () => {
    await seedParts("P-1");
    const mk = (): Promise<string> =>
      InvoiceDraft.create({
        supplier_name: "Acme",
        supplier_name_lc: "acme",
        invoice_no: "X-1",
        lines: [{ description: "B", sku: "P-1", qty: 2, rate: "4.00" }],
        status: "staged",
      }).then((d) => d._id.toString());
    const a = await mk();
    const b = await mk();
    await post(a);
    await expect(post(b)).rejects.toMatchObject({
      code: "INVOICE_DUPLICATE",
      status: 409,
    });
    expect((await InvoiceDraft.findById(b))?.status).toBe("duplicate");
    expect(await moves()).toHaveLength(1);
  });

  it("should post exactly one of two racing drafts with the same key", async () => {
    await seedParts("P-1");
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const d = await InvoiceDraft.create({
        supplier_name: "Acme",
        supplier_name_lc: "acme",
        invoice_no: "X-2",
        lines: [{ description: "B", sku: "P-1", qty: 2, rate: "4.00" }],
      });
      ids.push(d._id.toString());
    }
    const results = await Promise.allSettled(ids.map((id) => post(id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await InvoiceDraft.countDocuments({ status: "posted" })).toBe(1);
    expect(await moves()).toHaveLength(1);
  });

  it("should add stock without cost or price change when a line has no rate", async () => {
    await seedParts("P-1");
    await Part.updateOne({ _id: "P-1" }, { $set: { price: "9.00" } });
    const id = await draft([{ description: "B", sku: "P-1", qty: 3 }]);
    await post(id);
    const [row] = await moves();
    expect(row.qty).toBe(3);
    expect(row.unit_cost).toBeUndefined();
    expect(Number((await Part.findById("P-1"))?.price?.toString())).toBe(9);
  });

  it("should use the last rate when the same part appears twice", async () => {
    await seedParts("P-1");
    const id = await draft([
      { description: "B", sku: "P-1", qty: 1, rate: 20 },
      { description: "B again", sku: "P-1", qty: 1, rate: 24 },
    ]);
    await post(id);
    expect(Number((await Part.findById("P-1"))?.price?.toString())).toBe(24);
    expect(await moves()).toHaveLength(2);
  });
});

describe("postInvoice with a linked purchase order", () => {
  const line = { description: "B", sku: "P-1", qty: 1, rate: 2 };

  it.each(["ordered", "transit"] as const)(
    "should receive the PO when it is %s",
    async (stage) => {
      await seedParts("P-1");
      const poId = await seedPo(stage);
      const res = await post(await draft([line], { poId }));
      expect(res.poId).toBe(poId);
      const po = await PurchaseOrder.findById(poId);
      expect(po?.stage).toBe("received");
      expect(po?.received_at).toBeInstanceOf(Date);
    },
  );

  it.each([
    ["draft", {}],
    ["ordered", { cant_supply: true }],
  ] as const)(
    "should roll back everything when the PO is %s",
    async (stage, extra) => {
      await seedParts("P-1");
      const poId = await seedPo(stage, extra);
      const id = await draft([line], { poId });
      await expect(post(id)).rejects.toMatchObject({
        code: "PO_STAGE_CONFLICT",
        status: 409,
        message: "PO-001 can't be received now.",
      });
      expect(await moves()).toHaveLength(0);
      expect((await InvoiceDraft.findById(id))?.status).toBe("staged");
      expect((await Part.findById("P-1"))?.price).toBeUndefined();
    },
  );

  it("should post and leave the PO unchanged when it is already received", async () => {
    await seedParts("P-1");
    const receivedAt = new Date("2026-01-01T00:00:00Z");
    const poId = await seedPo("received", { received_at: receivedAt });
    await post(await draft([line], { poId }));
    const po = await PurchaseOrder.findById(poId);
    expect(po?.received_at?.getTime()).toBe(receivedAt.getTime());
    expect(await moves()).toHaveLength(1);
  });
});

describe("partCost", () => {
  it("should return the weighted average of costed receives", async () => {
    await StockMove.create([
      { sku: "P-1", qty: 10, type: "receive", unit_cost: "20.00" },
      { sku: "P-1", qty: 30, type: "receive", unit_cost: "24.00" },
    ]);
    await expect(partCost("P-1")).resolves.toBe(23);
  });

  it("should ignore receives without a cost", async () => {
    await StockMove.create([
      { sku: "P-1", qty: 10, type: "receive", unit_cost: "20.00" },
      { sku: "P-1", qty: 90, type: "receive" },
    ]);
    await expect(partCost("P-1")).resolves.toBe(20);
  });

  it("should return null when nothing was received with a cost", async () => {
    await StockMove.create([{ sku: "P-1", qty: 5, type: "receive" }]);
    await expect(partCost("P-1")).resolves.toBeNull();
  });
});
