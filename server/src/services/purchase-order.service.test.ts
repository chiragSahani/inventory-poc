import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { AppUser } from "../models/AppUser.js";
import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { Supplier } from "../models/Supplier.js";
import type { AuthUser } from "../types/auth.types.js";
import type { PoAction } from "../types/purchase-order.types.js";
import { bumpCounter } from "../repositories/counter.repository.js";
import { getPo, listPos } from "./purchase-order-query.service.js";
import {
  createPurchaseOrder,
  transitionPurchaseOrder,
} from "./purchase-order.service.js";

const uid = (): string => new Types.ObjectId().toHexString();
const admin: AuthUser = { sub: uid(), role: "admin" };
let phone = 9000000000;

async function seedSupplier(name = "Acme", leadDays = 7): Promise<string> {
  const s = await Supplier.create({ name, lead_days: leadDays });
  return s._id.toString();
}

async function supplierUser(
  supplierId: string | undefined,
  active = true,
): Promise<AuthUser> {
  const u = await AppUser.create({
    name: "Sup",
    role: "supplier",
    wa_phone: String(phone++),
    password_hash: "x",
    supplier_id: supplierId,
    active,
  });
  return { sub: u._id.toString(), role: "supplier" };
}

async function newPo(supplierId: string): Promise<string> {
  await Part.updateOne(
    { _id: "P-1" },
    { $setOnInsert: { name: "Bearing" } },
    { upsert: true },
  );
  const po = await createPurchaseOrder({
    supplierId,
    lines: [{ sku: "P-1", qty: 2 }],
    createdBy: admin.sub,
  });
  return po.id;
}

function act(
  id: string,
  action: PoAction,
  user: AuthUser,
  expectedOn?: string,
) {
  return transitionPurchaseOrder({ id, action, user, expectedOn });
}

async function ordered(): Promise<{ id: string; sup: AuthUser }> {
  const sid = await seedSupplier();
  const sup = await supplierUser(sid);
  const id = await newPo(sid);
  await act(id, "approve", admin);
  return { id, sup };
}

describe("createPurchaseOrder", () => {
  it("should number POs PO-001, PO-002 independently of issue_seq", async () => {
    await bumpCounter("issue_seq");
    await bumpCounter("issue_seq");
    const sid = await seedSupplier();
    expect(await newPo(sid)).toBe("PO-001");
    expect(await newPo(sid)).toBe("PO-002");
  });

  it("should build the summary from part names", async () => {
    await Part.create([
      { _id: "P-1", name: "Bearing" },
      { _id: "P-2", name: "V-belt" },
    ]);
    const po = await createPurchaseOrder({
      supplierId: await seedSupplier(),
      lines: [
        { sku: "P-1", qty: 2 },
        { sku: "P-2", qty: 5 },
      ],
      createdBy: admin.sub,
    });
    expect(po.summary).toBe("2 × Bearing, 5 × V-belt");
    expect(po.stage).toBe("draft");
  });

  it("should return 404 and burn no number when the part is unknown", async () => {
    const supplierId = await seedSupplier();
    await expect(
      createPurchaseOrder({
        supplierId,
        lines: [{ sku: "NOPE", qty: 1 }],
        createdBy: admin.sub,
      }),
    ).rejects.toMatchObject({ status: 404, message: "Part not found." });
    expect(await Counter.findById("po_seq")).toBeNull();
  });

  it("should return 404 when the supplier is unknown", async () => {
    await expect(
      createPurchaseOrder({
        supplierId: uid(),
        lines: [{ sku: "P-1", qty: 1 }],
        createdBy: admin.sub,
      }),
    ).rejects.toMatchObject({ status: 404, message: "Supplier not found." });
  });
});

describe("transitions", () => {
  it("should approve a draft with expected_on from the supplier lead days", async () => {
    const sid = await seedSupplier("Acme", 3);
    const id = await newPo(sid);
    const res = await act(id, "approve", admin);
    const expected = new Date(Date.now() + 3 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    expect(res.changed).toBe(true);
    expect(res.message).toBe(
      `PO-001 ordered from Acme. Expected by ${expected}.`,
    );
    const stored = await PurchaseOrder.findById(id);
    expect(stored?.stage).toBe("ordered");
    expect(stored?.ordered_at).toBeInstanceOf(Date);
    expect(stored?.approved_by?.toString()).toBe(admin.sub);
    expect(stored?.expected_on?.toISOString().slice(0, 10)).toBe(expected);
  });

  it("should treat a repeated approve as a no-op", async () => {
    const { id } = await ordered();
    const res = await act(id, "approve", admin);
    expect(res).toMatchObject({
      changed: false,
      message: "PO-001 was already sent.",
    });
  });

  it("should hold, repeat hold, then approve and clear held", async () => {
    const id = await newPo(await seedSupplier());
    expect((await act(id, "hold", admin)).changed).toBe(true);
    const again = await act(id, "hold", admin);
    expect(again).toMatchObject({
      changed: false,
      message: "PO-001 kept on hold.",
    });
    await act(id, "approve", admin);
    expect((await PurchaseOrder.findById(id))?.held).toBe(false);
  });

  it("should return 409 when holding a PO that was already sent", async () => {
    const { id } = await ordered();
    await expect(act(id, "hold", admin)).rejects.toMatchObject({
      code: "PO_STAGE_CONFLICT",
      message: "PO-001 was already sent.",
    });
  });

  it("should confirm, then no-op on repeat, keeping the stage ordered", async () => {
    const { id, sup } = await ordered();
    const res = await act(id, "confirm", sup, "2030-01-15");
    expect(res.message).toBe(
      "Thank you. Mark PO-001 as dispatched when the goods leave.",
    );
    const stored = await PurchaseOrder.findById(id);
    expect(stored?.confirmed_at).toBeInstanceOf(Date);
    expect(stored?.expected_on?.toISOString().slice(0, 10)).toBe("2030-01-15");
    expect(stored?.stage).toBe("ordered");
    const again = await act(id, "confirm", sup);
    expect(again).toMatchObject({
      changed: false,
      message: "PO-001 is already confirmed.",
    });
  });

  it("should dispatch without confirm and stay transit on repeat", async () => {
    const { id, sup } = await ordered();
    const res = await act(id, "dispatch", sup);
    expect(res.message).toBe("PO-001 marked as dispatched.");
    const again = await act(id, "dispatch", sup);
    expect(again).toMatchObject({
      changed: false,
      message: "PO-001 is already dispatched.",
    });
    const stored = await PurchaseOrder.findById(id);
    expect(stored?.stage).toBe("transit");
    expect(stored?.dispatched_at).toBeInstanceOf(Date);
  });

  it("should block confirm and dispatch once cant-supply is set", async () => {
    const { id, sup } = await ordered();
    expect((await act(id, "cant-supply", sup)).message).toBe(
      "Noted. PO-001 marked as can't supply.",
    );
    expect((await act(id, "cant-supply", sup)).changed).toBe(false);
    for (const action of ["confirm", "dispatch"] as const) {
      await expect(act(id, action, sup)).rejects.toMatchObject({
        code: "PO_STAGE_CONFLICT",
        message: "PO-001 is marked as can't supply.",
      });
    }
  });

  it("should return 409 for cant-supply after dispatch or receipt", async () => {
    const { id, sup } = await ordered();
    await act(id, "dispatch", sup);
    await expect(act(id, "cant-supply", sup)).rejects.toMatchObject({
      message: "PO-001 is already dispatched.",
    });
    await PurchaseOrder.updateOne({ _id: id }, { $set: { stage: "received" } });
    await expect(act(id, "cant-supply", sup)).rejects.toMatchObject({
      message: "PO-001 is already received.",
    });
  });
});

describe("supplier scoping", () => {
  it("should give 404 on another supplier's PO for get, list and confirm", async () => {
    const a = await supplierUser(await seedSupplier("A"));
    const { id } = await ordered();
    await expect(getPo(id, a)).rejects.toMatchObject({ status: 404 });
    await expect(act(id, "confirm", a)).rejects.toMatchObject({ status: 404 });
    const list = await listPos(a, { page: 1, limit: 10 });
    expect(list.total).toBe(0);
  });

  it("should hide drafts from the owning supplier", async () => {
    const sid = await seedSupplier();
    const sup = await supplierUser(sid);
    const id = await newPo(sid);
    await expect(getPo(id, sup)).rejects.toMatchObject({ status: 404 });
    await expect(act(id, "confirm", sup)).rejects.toMatchObject({
      status: 404,
    });
    expect((await listPos(sup, { page: 1, limit: 10 })).total).toBe(0);
    expect(
      (await listPos(sup, { page: 1, limit: 10, stage: "draft" })).total,
    ).toBe(0);
    await act(id, "approve", admin);
    expect((await listPos(sup, { page: 1, limit: 10 })).total).toBe(1);
    expect((await getPo(id, sup)).id).toBe(id);
  });

  it("should give 403 for unlinked and inactive supplier users", async () => {
    const unlinked = await supplierUser(undefined);
    const inactive = await supplierUser(await seedSupplier(), false);
    for (const user of [
      unlinked,
      inactive,
      { sub: uid(), role: "supplier" as const },
    ]) {
      await expect(listPos(user, { page: 1, limit: 10 })).rejects.toMatchObject(
        {
          status: 403,
          code: "FORBIDDEN",
        },
      );
    }
  });

  it("should let staff see every PO including drafts", async () => {
    const id = await newPo(await seedSupplier());
    expect((await getPo(id, admin)).stage).toBe("draft");
    expect((await listPos(admin, { page: 1, limit: 10 })).total).toBe(1);
  });
});

describe("concurrency", () => {
  it("should let exactly one of five concurrent approves win", async () => {
    const id = await newPo(await seedSupplier());
    const res = await Promise.all(
      Array.from({ length: 5 }, () => act(id, "approve", admin)),
    );
    expect(res.filter((r) => r.changed)).toHaveLength(1);
  });

  it("should let exactly one of five concurrent confirms win", async () => {
    const { id, sup } = await ordered();
    const res = await Promise.all(
      Array.from({ length: 5 }, () => act(id, "confirm", sup)),
    );
    expect(res.filter((r) => r.changed)).toHaveLength(1);
  });
});
