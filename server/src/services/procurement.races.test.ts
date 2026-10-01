import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { AppUser } from "../models/AppUser.js";
import { Counter } from "../models/Counter.js";
import { InvoiceDraft } from "../models/InvoiceDraft.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import { Supplier } from "../models/Supplier.js";
import type { AuthUser } from "../types/auth.types.js";
import type { DraftLineInput } from "../types/invoice-draft.types.js";
import {
  createInvoiceDraft,
  matchLine,
  rejectInvoiceDraft,
} from "./invoice-draft.service.js";
import { postInvoice } from "./invoice-posting.service.js";
import { createIssueRequest } from "./issue-request.service.js";
import {
  createPurchaseOrder,
  transitionPurchaseOrder,
} from "./purchase-order.service.js";

const ROUNDS = 5;
const rounds = Array.from({ length: ROUNDS }, (_, i) => i);
const uid = (): string => new Types.ObjectId().toHexString();
const admin = (): AuthUser => ({ sub: uid(), role: "admin" });

async function seedParts(...skus: string[]): Promise<void> {
  await Part.create(skus.map((sku) => ({ _id: sku, name: `Part ${sku}` })));
}

async function draft(
  lines: DraftLineInput[],
  no: string,
  poId?: string,
): Promise<string> {
  const res = await createInvoiceDraft({
    supplierName: "Acme Tools",
    invoiceNo: no,
    poId,
    lines,
    receivedFrom: "app",
  });
  return res.draft.id;
}

const line = (sku: string | null, qty = 4): DraftLineInput => ({
  description: `Item ${sku ?? "open"}`,
  sku,
  qty,
  rate: 10,
});

async function orderedPo(supplierId: string): Promise<string> {
  const po = await createPurchaseOrder({
    supplierId,
    lines: [{ sku: "P-1", qty: 4 }],
    createdBy: uid(),
  });
  await transitionPurchaseOrder({
    id: po.id,
    action: "approve",
    user: admin(),
  });
  return po.id;
}

describe("procurement races", () => {
  it.each(rounds)(
    "should write one set of moves when two posts race (round %i)",
    async (i) => {
      await seedParts("P-1");
      const id = await draft([line("P-1")], `INV-${i}`);
      const res = await Promise.all([
        postInvoice({ id, userId: uid() }),
        postInvoice({ id, userId: uid() }),
      ]);
      expect(res.map((r) => r.outcome).sort()).toEqual([
        "already_posted",
        "posted",
      ]);
      expect(await StockMove.countDocuments({ type: "receive" })).toBe(1);
    },
  );

  it.each(rounds)(
    "should never both post and reject a draft (round %i)",
    async (i) => {
      await seedParts("P-1");
      const id = await draft([line("P-1")], `INV-${i}`);
      const [p, r] = await Promise.allSettled([
        postInvoice({ id, userId: uid() }),
        rejectInvoiceDraft(id),
      ]);
      const stored = await InvoiceDraft.findById(id);
      const moves = await StockMove.countDocuments({ type: "receive" });
      if (stored?.status === "posted") {
        expect(moves).toBe(1);
        expect(p.status).toBe("fulfilled");
        expect(r.status).toBe("rejected");
      } else {
        expect(stored?.status).toBe("rejected");
        expect(moves).toBe(0);
        expect(p.status).toBe("rejected");
        expect(r.status).toBe("fulfilled");
      }
    },
  );

  it.each(rounds)(
    "should keep post and an unmatched line consistent when they race (round %i)",
    async (i) => {
      await seedParts("P-1", "P-2");
      const id = await draft([line("P-1"), line(null)], `INV-${i}`);
      const [p, m] = await Promise.allSettled([
        postInvoice({ id, userId: uid() }),
        matchLine(id, 1, "P-2"),
      ]);
      const stored = await InvoiceDraft.findById(id);
      const moves = await StockMove.countDocuments({ type: "receive" });
      expect(m.status).toBe("fulfilled");
      expect(stored?.lines[1].sku).toBe("P-2");
      if (p.status === "fulfilled") {
        expect(stored?.status).toBe("posted");
        expect(moves).toBe(2);
        return;
      }
      expect(p.reason).toMatchObject({ code: "UNMATCHED_LINES" });
      expect(stored?.status).toBe("staged");
      expect(moves).toBe(0);
    },
  );

  it.each(rounds)(
    "should post the sku the draft ends with when a match races the post (round %i)",
    async (i) => {
      await seedParts("P-1", "P-2");
      const id = await draft([line("P-1")], `INV-${i}`);
      const [p, m] = await Promise.allSettled([
        postInvoice({ id, userId: uid() }),
        matchLine(id, 0, "P-2"),
      ]);
      const stored = await InvoiceDraft.findById(id);
      const rows = await StockMove.find({ type: "receive" });
      expect(p.status).toBe("fulfilled");
      expect(stored?.status).toBe("posted");
      expect(rows).toHaveLength(1);
      expect(rows[0].sku).toBe(stored?.lines[0].sku);
      if (m.status === "rejected")
        expect(m.reason).toMatchObject({ code: "INVOICE_NOT_STAGED" });
    },
  );

  it.each(rounds)(
    "should end received or cant_supply, never both, when post races cant-supply (round %i)",
    async (i) => {
      await seedParts("P-1");
      const supplierId = (await Supplier.create({ name: "Acme" })).id as string;
      const sup = await AppUser.create({
        name: "Sup",
        role: "supplier",
        wa_phone: `91000000${i}0`,
        password_hash: "x",
        supplier_id: supplierId,
      });
      const poId = await orderedPo(supplierId);
      const id = await draft([line("P-1")], `INV-${i}`, poId);
      const [p, c] = await Promise.allSettled([
        postInvoice({ id, userId: uid() }),
        transitionPurchaseOrder({
          id: poId,
          action: "cant-supply",
          user: { sub: sup.id as string, role: "supplier" },
        }),
      ]);
      const po = await PurchaseOrder.findById(poId);
      const stored = await InvoiceDraft.findById(id);
      const moves = await StockMove.countDocuments({ type: "receive" });
      if (po?.stage === "received") {
        expect(po.cant_supply).toBe(false);
        expect(p.status).toBe("fulfilled");
        expect(c.status).toBe("rejected");
        expect(moves).toBe(1);
        expect(stored?.status).toBe("posted");
        return;
      }
      expect(po?.stage).toBe("ordered");
      expect(po?.cant_supply).toBe(true);
      expect(p.status).toBe("rejected");
      expect(p.status === "rejected" && p.reason).toMatchObject({
        code: "PO_STAGE_CONFLICT",
      });
      expect(moves).toBe(0);
      expect(stored?.status).toBe("staged");
    },
  );

  it.each(rounds)(
    "should report exactly one changed approve when two admins race (round %i)",
    async (i) => {
      await seedParts("P-1");
      const supplierId = (await Supplier.create({ name: `Acme ${i}` }))
        .id as string;
      const po = await createPurchaseOrder({
        supplierId,
        lines: [{ sku: "P-1", qty: 1 }],
        createdBy: uid(),
      });
      const res = await Promise.all([
        transitionPurchaseOrder({
          id: po.id,
          action: "approve",
          user: admin(),
        }),
        transitionPurchaseOrder({
          id: po.id,
          action: "approve",
          user: admin(),
        }),
      ]);
      expect(res.filter((r) => r.changed)).toHaveLength(1);
      expect((await PurchaseOrder.findById(po.id))?.stage).toBe("ordered");
    },
  );

  it.each(rounds)(
    "should give concurrent PO creates distinct ids independent of issue_seq (round %i)",
    async () => {
      await seedParts("P-1");
      await Part.updateOne({ _id: "P-1" }, { $set: { price: "1.00" } });
      await StockMove.create({ sku: "P-1", qty: 100, type: "opening" });
      const supplierId = (await Supplier.create({ name: "Acme" })).id as string;
      const mk = () =>
        createPurchaseOrder({
          supplierId,
          lines: [{ sku: "P-1", qty: 1 }],
          createdBy: uid(),
        });
      const issue = () =>
        createIssueRequest({
          sku: "P-1",
          qty: 1,
          via: "app",
          requestedBy: uid(),
        });
      const settled = await Promise.all([
        mk(),
        mk(),
        mk(),
        mk(),
        mk(),
        issue(),
        issue(),
      ]);
      const ids = settled.slice(0, 5).map((p) => (p as { id: string }).id);
      expect(new Set(ids).size).toBe(5);
      expect(ids.slice().sort()).toEqual([
        "PO-001",
        "PO-002",
        "PO-003",
        "PO-004",
        "PO-005",
      ]);
      expect((await Counter.findById("po_seq"))?.seq).toBe(5);
      expect((await Counter.findById("issue_seq"))?.seq).toBe(2);
    },
  );
});
