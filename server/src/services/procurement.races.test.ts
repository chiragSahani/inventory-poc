import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import { Supplier } from "../models/Supplier.js";
import type { AuthUser } from "../types/auth.types.js";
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

describe("procurement races", () => {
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
