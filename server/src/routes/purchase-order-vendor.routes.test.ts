import { describe, expect, it } from "vitest";

import { bearer, call, seedPart, seedSupplier } from "../test/route-helpers.js";

const LINES = [{ sku: "P-1", qty: 2 }];

async function storeDraft(): Promise<string> {
  await seedPart();
  const res = await call(
    "post",
    "/api/purchase-orders",
    await bearer("store"),
    { lines: LINES },
  );
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

describe("a storekeeper's order without a vendor", () => {
  it("should give the store the part names it needs for the form", async () => {
    await seedPart();
    const res = await call("get", "/api/purchase-orders/part-options", await bearer("store"));
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ id: "P-1" });
  });

  it("should save a draft with no vendor when the store raises it", async () => {
    await seedPart();
    const res = await call(
      "post",
      "/api/purchase-orders",
      await bearer("store"),
      { lines: LINES },
    );
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      stage: "draft",
      supplierId: null,
      supplierName: "No vendor yet",
    });
    const list = await call(
      "get",
      "/api/purchase-orders",
      await bearer("admin"),
    );
    expect(list.body.data[0].supplierName).toBe("No vendor yet");
  });

  it("should return 403 when the store picks a vendor", async () => {
    await seedPart();
    const sid = await seedSupplier();
    const res = await call(
      "post",
      "/api/purchase-orders",
      await bearer("store"),
      { supplierId: sid, lines: LINES },
    );
    expect(res.status).toBe(403);
  });

  it("should refuse to send or approve it until the owner picks the vendor", async () => {
    const id = await storeDraft();
    const send = await call(
      "post",
      `/api/purchase-orders/${id}/send`,
      await bearer("admin"),
      {},
    );
    expect(send.status).toBe(409);
    expect(send.body.error.message).toBe(
      "Pick the vendor before sending this order.",
    );
    expect(
      (
        await call(
          "post",
          `/api/purchase-orders/${id}/approve`,
          await bearer("admin"),
        )
      ).status,
    ).toBe(409);
  });

  it("should let only the owner pick the vendor, then send it", async () => {
    const id = await storeDraft();
    const sid = await seedSupplier("Acme");
    const byManager = await call(
      "patch",
      `/api/purchase-orders/${id}`,
      await bearer("manager"),
      { supplierId: sid, lines: LINES },
    );
    expect(byManager.status).toBe(403);
    const byOwner = await call(
      "patch",
      `/api/purchase-orders/${id}`,
      await bearer("admin"),
      { supplierId: sid, lines: LINES },
    );
    expect(byOwner.body.data).toMatchObject({
      supplierId: sid,
      supplierName: "Acme",
    });
    expect(
      (
        await call(
          "post",
          `/api/purchase-orders/${id}/send`,
          await bearer("admin"),
          {},
        )
      ).body.data.stage,
    ).toBe("ordered");
  });

  it("should let a manager edit the lines without picking a vendor", async () => {
    const id = await storeDraft();
    const res = await call(
      "patch",
      `/api/purchase-orders/${id}`,
      await bearer("manager"),
      { lines: [{ sku: "P-1", qty: 5 }] },
    );
    expect(res.status).toBe(200);
    expect(res.body.data.supplierId).toBeNull();
  });

  it("should refuse a stock-in scan against it", async () => {
    const id = await storeDraft();
    const res = await call(
      "post",
      "/api/issue-requests",
      await bearer("store"),
      { sku: "P-1", qty: 1, kind: "receive", ref: id },
    );
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe(
      "This order has no vendor yet. Ask the owner to pick one.",
    );
  });
});
