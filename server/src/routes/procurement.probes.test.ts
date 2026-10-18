import { describe, expect, it } from "vitest";

import {
  bearer,
  call,
  expectClean,
  seedPart,
  seedSupplier,
  supplierBearer,
} from "../test/route-helpers.js";

describe("hostile input", () => {
  it.each([
    ["/api/purchase-orders/xyz", 404],
    ["/api/suppliers/not-an-id", 404],
  ] as const)("should return %s -> %i without a 500", async (path, status) => {
    const res = await call("get", path, await bearer("admin"));
    expect(res.status).toBe(status);
    expectClean(res.body);
    expect(JSON.stringify(res.body)).not.toMatch(/Cast|BSON|stack|ObjectId/i);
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
      expect([200, 400], q).toContain(res.status);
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

describe("supplier scoping over http", () => {
  it("should hide drafts and other suppliers POs with 404 and block part reads", async () => {
    await seedPart();
    const a = await seedSupplier("A");
    const b = await seedSupplier("B");
    const store = await bearer("manager");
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
