import { describe, expect, it } from "vitest";

import { InvoiceDraft } from "../models/InvoiceDraft.js";
import {
  bearer,
  call,
  expectClean,
  seedPart,
  seedSupplier,
  supplierBearer,
} from "../test/route-helpers.js";

const D = "/api/invoice-drafts";

describe("hostile input", () => {
  it.each([
    ["/api/purchase-orders/xyz", 404],
    ["/api/suppliers/not-an-id", 404],
    [`${D}/..%2Fx`, 404],
    [`${D}/../x`, 404],
    [`${D}/xyz`, 404],
    [`${D}/${"a".repeat(24)}/lines/abc`, 404],
    [`${D}/${"a".repeat(24)}/lines/-1`, 404],
  ] as const)("should return %s -> %i without a 500", async (path, status) => {
    const method = path.includes("/lines/") ? "patch" : "get";
    const res = await call(method, path, await bearer("admin"), { sku: null });
    expect(res.status).toBe(status);
    expectClean(res.body);
    expect(JSON.stringify(res.body)).not.toMatch(/Cast|BSON|stack|ObjectId/i);
  });

  it("should not 500 on huge or negative line indexes of a real draft", async () => {
    await seedPart();
    const made = await call("post", D, await bearer("store"), {
      supplierName: "Acme",
      invoiceNo: "I-1",
      lines: [{ description: "x", qty: 1 }],
    });
    const id = made.body.data.draft.id as string;
    for (const idx of ["-1", "5", "99999999999999999999", "1e3", "0x1"]) {
      const res = await call(
        "patch",
        `${D}/${id}/lines/${idx}`,
        await bearer("store"),
        {
          sku: "P-1",
        },
      );
      expect(res.status, idx).toBe(404);
    }
  });

  it("should ignore or reject operator objects in queries", async () => {
    const admin = await bearer("admin");
    for (const q of [
      "stage[$ne]=x",
      "stage[$ne]=draft",
      "status[$ne]=x",
      "page[$gt]=1",
      "limit=abc",
    ]) {
      const res = await call("get", `/api/purchase-orders?${q}`, admin);
      const res2 = await call("get", `${D}?${q}`, admin);
      expect([200, 400], q).toContain(res.status);
      expect([200, 400], q).toContain(res2.status);
    }
    const bad = await call("get", "/api/purchase-orders?stage=$ne", admin);
    expect(bad.status).toBe(400);
  });

  it("should reject unknown keys and operator objects in bodies", async () => {
    const store = await bearer("store");
    const supplierId = await seedSupplier();
    await seedPart();
    const cases: [string, unknown][] = [
      [
        "/api/purchase-orders",
        { supplierId, lines: [{ sku: "P-1", qty: 1 }], stage: "received" },
      ],
      [
        "/api/purchase-orders",
        { supplierId: { $ne: "x" }, lines: [{ sku: "P-1", qty: 1 }] },
      ],
      [
        "/api/purchase-orders",
        { supplierId, lines: [{ sku: { $ne: "x" }, qty: 1 }] },
      ],
      [
        "/api/purchase-orders",
        { supplierId, lines: [{ sku: "P-1", qty: 1, price: 5 }] },
      ],
      [
        D,
        {
          supplierName: "A",
          invoiceNo: "1",
          lines: [{ description: "x", qty: 1, unitCost: 3 }],
        },
      ],
      [
        D,
        {
          supplierName: "A",
          invoiceNo: "1",
          stage: "received",
          lines: [{ description: "x", qty: 1 }],
        },
      ],
      [
        D,
        {
          supplierName: { $ne: 1 },
          invoiceNo: "1",
          lines: [{ description: "x", qty: 1 }],
        },
      ],
      [
        D,
        {
          supplierName: "A",
          invoiceNo: { $gt: "" },
          lines: [{ description: "x", qty: 1 }],
        },
      ],
      [
        D,
        {
          supplierName: "A",
          invoiceNo: "1",
          poId: { $ne: null },
          lines: [{ description: "x", qty: 1 }],
        },
      ],
      [
        D,
        {
          supplierName: "A",
          invoiceNo: "1",
          lines: [{ description: "x", qty: 1, rate: 19.999 }],
        },
      ],
      [
        D,
        {
          supplierName: "A",
          invoiceNo: "1",
          lines: [{ description: "x", qty: 1, sku: { $ne: 1 } }],
        },
      ],
    ];
    for (const [path, body] of cases) {
      const res = await call("post", path, store, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("should reject stage/price in supplier action bodies", async () => {
    const supplierId = await seedSupplier();
    const sup = await supplierBearer(supplierId);
    for (const body of [
      { stage: "received" },
      { expectedOn: "2026-02-30" },
      { price: 1 },
    ]) {
      const res = await call(
        "post",
        "/api/purchase-orders/PO-001/dispatch",
        sup,
        body,
      );
      expect(res.status).toBe(400);
    }
  });
});

describe("money", () => {
  it("should compute 19.99 x 3 as 59.97 and store Decimal128 strings", async () => {
    await seedPart();
    const res = await call("post", D, await bearer("store"), {
      supplierName: "Acme",
      invoiceNo: "I-2",
      lines: [
        { description: "x", sku: "P-1", qty: 3, rate: 19.99 },
        { description: "y", sku: "P-1", qty: 1, rate: 0.1 },
        { description: "z", sku: "P-1", qty: 1, rate: 0.2 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.data.draft.totalBeforeTax).toBe(60.27);
    const stored = await InvoiceDraft.findById(res.body.data.draft.id).lean();
    expect(stored?.total_before_tax?.toString()).toBe("60.27");
    expect(stored?.lines[0].rate?.toString()).toBe("19.99");
  });

  it("should round avgCost to 2 places", async () => {
    await seedPart();
    const store = await bearer("store");
    const admin = await bearer("admin");
    const mk = async (no: string, qty: number, rate: number): Promise<void> => {
      const d = await call("post", D, store, {
        supplierName: "Acme",
        invoiceNo: no,
        lines: [{ description: "x", sku: "P-1", qty, rate }],
      });
      await call("post", `${D}/${d.body.data.draft.id}/post`, admin);
    };
    await mk("A", 1, 10);
    await mk("B", 2, 10.01);
    const part = await call("get", "/api/parts/P-1", store);
    expect(part.body.data.avgCost).toBe(10.01);
    expect(part.body.data.price).toBe(10.01);
  });
});

describe("supplier scoping over http", () => {
  it("should hide drafts and other suppliers POs with 404 and block part reads", async () => {
    await seedPart();
    const a = await seedSupplier("A");
    const b = await seedSupplier("B");
    const store = await bearer("store");
    const admin = await bearer("admin");
    const po = await call("post", "/api/purchase-orders", store, {
      supplierId: b,
      lines: [{ sku: "P-1", qty: 1 }],
    });
    const id = po.body.data.id as string;
    const supA = await supplierBearer(a);
    const supB = await supplierBearer(b);
    expect((await call("get", `/api/purchase-orders/${id}`, supB)).status).toBe(
      404,
    );
    await call("post", `/api/purchase-orders/${id}/approve`, admin);
    expect((await call("get", `/api/purchase-orders/${id}`, supA)).status).toBe(
      404,
    );
    expect(
      (await call("post", `/api/purchase-orders/${id}/confirm`, supA)).status,
    ).toBe(404);
    expect((await call("get", `/api/purchase-orders/${id}`, supB)).status).toBe(
      200,
    );
    expect((await call("get", "/api/parts/P-1", supB)).status).toBe(403);
    expect((await call("get", "/api/parts", supB)).status).toBe(403);
    expect((await call("get", "/api/parts/P-1/moves", supB)).status).toBe(403);
    expect(
      (
        await call(
          "get",
          "/api/purchase-orders",
          await supplierBearer(undefined),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await call(
          "get",
          "/api/purchase-orders",
          await supplierBearer(b, false),
        )
      ).status,
    ).toBe(403);
  });
});
