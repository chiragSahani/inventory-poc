import { describe, expect, it } from "vitest";

import { PurchaseOrder } from "../models/PurchaseOrder.js";
import {
  bearer,
  call,
  expectClean,
  roleMatrix,
  seedPart,
  seedSupplier,
  supplierBearer,
} from "../test/route-helpers.js";

const buyers = ["admin", "manager", "store"] as const;
const PO = "/api/purchase-orders/PO-001";

describe("role matrix", () => {
  roleMatrix([
    ["post", "/api/purchase-orders", [...buyers]],
    ["get", "/api/purchase-orders", [...buyers, "supplier"]],
    ["get", PO, [...buyers, "supplier"]],
    ["post", `${PO}/approve`, ["admin"]],
    ["post", `${PO}/hold`, ["admin"]],
    ["post", `${PO}/confirm`, ["supplier"]],
    ["post", `${PO}/dispatch`, ["supplier"]],
    ["post", `${PO}/cant-supply`, ["supplier"]],
  ]);
});

async function newPo(supplierId: string, role = "manager"): Promise<string> {
  await seedPart();
  const res = await call(
    "post",
    "/api/purchase-orders",
    await bearer(role as "manager"),
    { supplierId, lines: [{ sku: "P-1", qty: 2 }] },
  );
  return res.body.data.id as string;
}

async function orderedPo(): Promise<{ id: string; sup: string }> {
  const sid = await seedSupplier();
  const id = await newPo(sid);
  await call(
    "post",
    `/api/purchase-orders/${id}/approve`,
    await bearer("admin"),
  );
  return { id, sup: await supplierBearer(sid) };
}

describe("POST /api/purchase-orders", () => {
  it.each(["admin", "manager"] as const)(
    "should return 201 draft when %s creates a PO",
    async (role) => {
      const sid = await seedSupplier();
      await seedPart();
      const res = await call(
        "post",
        "/api/purchase-orders",
        await bearer(role),
        {
          supplierId: sid,
          lines: [{ sku: "P-1", qty: 2 }],
        },
      );
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        id: "PO-001",
        stage: "draft",
        supplierId: sid,
        summary: "2 × Part P-1",
      });
      expectClean(res.body);
    },
  );

  it.each([
    ["stage in body", { stage: "received" }],
    ["price in body", { price: 5 }],
    [
      "duplicate skus",
      {
        lines: [
          { sku: "P-1", qty: 1 },
          { sku: "P-1", qty: 2 },
        ],
      },
    ],
    ["qty 2.5", { lines: [{ sku: "P-1", qty: 2.5 }] }],
    ["qty 0", { lines: [{ sku: "P-1", qty: 0 }] }],
    ["empty lines", { lines: [] }],
    ["non-hex supplierId", { supplierId: "xyz" }],
    ["line unitCost", { lines: [{ sku: "P-1", qty: 1, unitCost: 3 }] }],
  ])("should return 400 for %s", async (_n, patch) => {
    const body = {
      supplierId: "a".repeat(24),
      lines: [{ sku: "P-1", qty: 1 }],
      ...patch,
    };
    const res = await call(
      "post",
      "/api/purchase-orders",
      await bearer("admin"),
      body,
    );
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("should return the duplicate message for repeated part codes", async () => {
    const res = await call(
      "post",
      "/api/purchase-orders",
      await bearer("admin"),
      {
        supplierId: "a".repeat(24),
        lines: [
          { sku: "P-1", qty: 1 },
          { sku: "P-1", qty: 1 },
        ],
      },
    );
    expect(res.body.error.message).toContain("Each part can appear only once.");
  });

  it("should return 404 for an unknown supplier or part", async () => {
    await seedPart();
    const token = await bearer("admin");
    const noSup = await call("post", "/api/purchase-orders", token, {
      supplierId: "a".repeat(24),
      lines: [{ sku: "P-1", qty: 1 }],
    });
    expect(noSup.status).toBe(404);
    const sid = await seedSupplier();
    const noPart = await call("post", "/api/purchase-orders", token, {
      supplierId: sid,
      lines: [{ sku: "NOPE", qty: 1 }],
    });
    expect(noPart.status).toBe(404);
  });
});

describe("transitions", () => {
  it("should approve, then report a repeat as unchanged", async () => {
    const sid = await seedSupplier("Acme");
    const id = await newPo(sid);
    const token = await bearer("admin");
    const first = await call(
      "post",
      `/api/purchase-orders/${id}/approve`,
      token,
    );
    expect(first.status).toBe(200);
    expect(first.body.data.changed).toBe(true);
    expect(first.body.data.purchaseOrder.stage).toBe("ordered");
    expect(first.body.data.message).toMatch(
      /^PO-001 ordered from Acme\. Expected by /,
    );
    const again = await call(
      "post",
      `/api/purchase-orders/${id}/approve`,
      token,
    );
    expect(again.body.data).toMatchObject({
      changed: false,
      message: "PO-001 was already sent.",
    });
    expectClean(first.body);
  });

  it("should hold a draft and still allow approve after", async () => {
    const id = await newPo(await seedSupplier());
    const token = await bearer("admin");
    const held = await call("post", `/api/purchase-orders/${id}/hold`, token);
    expect(held.body.data.message).toBe("PO-001 kept on hold.");
    const again = await call("post", `/api/purchase-orders/${id}/hold`, token);
    expect(again.body.data.changed).toBe(false);
    const ok = await call("post", `/api/purchase-orders/${id}/approve`, token);
    expect(ok.body.data.purchaseOrder).toMatchObject({
      stage: "ordered",
      held: false,
    });
  });

  it("should return 409 PO_STAGE_CONFLICT when holding a sent PO", async () => {
    const { id } = await orderedPo();
    const res = await call(
      "post",
      `/api/purchase-orders/${id}/hold`,
      await bearer("admin"),
    );
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: "PO_STAGE_CONFLICT",
      message: "PO-001 was already sent.",
    });
  });

  it("should let the supplier confirm then dispatch with expectedOn", async () => {
    const { id, sup } = await orderedPo();
    const c = await call("post", `/api/purchase-orders/${id}/confirm`, sup, {
      expectedOn: "2030-01-15",
    });
    expect(c.body.data.purchaseOrder.expectedOn).toBe("2030-01-15");
    expect(c.body.data.purchaseOrder.confirmedAt).toBeDefined();
    const c2 = await call("post", `/api/purchase-orders/${id}/confirm`, sup);
    expect(c2.body.data).toMatchObject({
      changed: false,
      message: "PO-001 is already confirmed.",
    });
    const d = await call("post", `/api/purchase-orders/${id}/dispatch`, sup);
    expect(d.body.data.purchaseOrder.stage).toBe("transit");
    const d2 = await call("post", `/api/purchase-orders/${id}/dispatch`, sup);
    expect(d2.body.data.changed).toBe(false);
    expect(d2.body.data.purchaseOrder.stage).toBe("transit");
  });

  it("should block confirm and dispatch after cant-supply", async () => {
    const { id, sup } = await orderedPo();
    const cs = await call(
      "post",
      `/api/purchase-orders/${id}/cant-supply`,
      sup,
    );
    expect(cs.body.data.purchaseOrder.cantSupply).toBe(true);
    for (const a of ["confirm", "dispatch"]) {
      const res = await call("post", `/api/purchase-orders/${id}/${a}`, sup);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("PO_STAGE_CONFLICT");
    }
  });

  it("should return 409 for cant-supply after dispatch", async () => {
    const { id, sup } = await orderedPo();
    await call("post", `/api/purchase-orders/${id}/dispatch`, sup);
    const res = await call(
      "post",
      `/api/purchase-orders/${id}/cant-supply`,
      sup,
    );
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe("PO-001 is already dispatched.");
  });

  it("should return 404 when a supplier acts on a draft", async () => {
    const sid = await seedSupplier();
    const id = await newPo(sid);
    const res = await call(
      "post",
      `/api/purchase-orders/${id}/confirm`,
      await supplierBearer(sid),
    );
    expect(res.status).toBe(404);
  });

  it.each([
    ["approve", { stage: "received" }],
    ["hold", { price: 1 }],
    ["cant-supply", { x: 1 }],
  ])("should return 400 for a body on %s", async (action, body) => {
    const { id, sup } = await orderedPo();
    const token = action === "cant-supply" ? sup : await bearer("admin");
    const res = await call(
      "post",
      `/api/purchase-orders/${id}/${action}`,
      token,
      body,
    );
    expect(res.status).toBe(400);
  });

  it.each([
    ["stage body", { stage: "received" }],
    ["bad date", { expectedOn: "2030-02-31" }],
    ["bad format", { expectedOn: "15/01/2030" }],
  ])("should return 400 on dispatch for %s", async (_n, body) => {
    const { id, sup } = await orderedPo();
    const res = await call(
      "post",
      `/api/purchase-orders/${id}/dispatch`,
      sup,
      body,
    );
    expect(res.status).toBe(400);
    expect((await PurchaseOrder.findById(id))?.stage).toBe("ordered");
  });

  it("should return 404 for an unknown PO", async () => {
    const res = await call("post", `${PO}/approve`, await bearer("admin"));
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Purchase order PO-001 not found.");
  });
});

describe("supplier scoping", () => {
  it("should hide other suppliers POs and drafts from a supplier", async () => {
    const a = await seedSupplier("A");
    const b = await seedSupplier("B");
    const mine = await newPo(a);
    await call(
      "post",
      `/api/purchase-orders/${mine}/approve`,
      await bearer("admin"),
    );
    const draftA = await newPo(a);
    const theirs = await newPo(b);
    await call(
      "post",
      `/api/purchase-orders/${theirs}/approve`,
      await bearer("admin"),
    );
    const token = await supplierBearer(a);

    const list = await call("get", "/api/purchase-orders", token);
    expect(list.body.data.map((p: { id: string }) => p.id)).toEqual([mine]);
    expect(list.body.meta.total).toBe(1);
    expect(
      (await call("get", `/api/purchase-orders/${theirs}`, token)).status,
    ).toBe(404);
    expect(
      (await call("get", `/api/purchase-orders/${draftA}`, token)).status,
    ).toBe(404);
    const conf = await call(
      "post",
      `/api/purchase-orders/${theirs}/confirm`,
      token,
    );
    expect(conf.status).toBe(404);
    expect(
      (await call("get", `/api/purchase-orders/${mine}`, token)).status,
    ).toBe(200);
  });

  it("should return 403 for an unlinked or inactive supplier user", async () => {
    const sid = await seedSupplier();
    for (const token of [
      await supplierBearer(undefined),
      await supplierBearer(sid, false),
    ]) {
      const res = await call("get", "/api/purchase-orders", token);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }
  });
});

describe("GET /api/purchase-orders", () => {
  it("should paginate, filter by stage, and reject a bad stage", async () => {
    const sid = await seedSupplier();
    await newPo(sid);
    const two = await newPo(sid);
    const token = await bearer("manager");
    await call(
      "post",
      `/api/purchase-orders/${two}/approve`,
      await bearer("admin"),
    );
    const page = await call("get", "/api/purchase-orders?limit=1", token);
    expect(page.body.data).toHaveLength(1);
    expect(page.body.data[0].id).toBe("PO-002");
    expect(page.body.meta).toMatchObject({ page: 1, limit: 1, total: 2 });
    const drafts = await call("get", "/api/purchase-orders?stage=draft", token);
    expect(drafts.body.meta.total).toBe(1);
    expectClean(page.body);
    expect(
      (await call("get", "/api/purchase-orders?stage=x", token)).status,
    ).toBe(400);
  });
});
