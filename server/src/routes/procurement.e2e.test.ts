import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import {
  bearer,
  call,
  seedCustomer,
  seedSupplier,
  supplierBearer,
} from "../test/route-helpers.js";

async function runFlow(
  criticality: "Essential" | "Vital",
): Promise<{ requestStatus: string; autoReason: string | null; part: string }> {
  const sku = `E2E-${criticality}`;
  await Part.create({ _id: sku, name: `Bearing ${criticality}`, criticality });
  const supplierId = await seedSupplier("Acme Tools");
  const store = await bearer("store");
  const admin = await bearer("admin");
  const supplier = await supplierBearer(supplierId);

  const po = await call("post", "/api/purchase-orders", store, {
    lines: [{ sku, qty: 10 }],
  });
  expect(po.status).toBe(201);
  const poId = po.body.data.id as string;
  expect(po.body.data.stage).toBe("draft");
  expect(po.body.data.supplierId).toBeNull();
  expect(
    (await call("patch", `/api/purchase-orders/${poId}`, admin, { supplierId, lines: [{ sku, qty: 10 }] })).status,
  ).toBe(200);
  expect((await call("get", `/api/parts/${sku}`, store)).body.data.price).toBe(
    undefined,
  );

  expect(
    (await call("post", `/api/purchase-orders/${poId}/approve`, admin)).body
      .data.changed,
  ).toBe(true);
  expect(
    (await call("post", `/api/purchase-orders/${poId}/confirm`, supplier))
      .status,
  ).toBe(200);
  const dispatched = await call(
    "post",
    `/api/purchase-orders/${poId}/dispatch`,
    supplier,
  );
  expect(dispatched.body.data.purchaseOrder.stage).toBe("transit");

  const draft = await call("post", "/api/invoice-drafts", admin, {
    supplierName: "Acme Tools",
    invoiceNo: "INV-E2E",
    poId,
    lines: [{ description: "Bearing", sku, qty: 10, rate: 25 }],
  });
  expect(draft.status).toBe(201);
  const posted = await call(
    "post",
    `/api/invoice-drafts/${draft.body.data.draft.id}/post`,
    admin,
  );
  expect(posted.status).toBe(200);
  expect(posted.body.data).toMatchObject({
    outcome: "posted",
    units: 10,
    poId,
  });

  const partRes = await call("get", `/api/parts/${sku}`, admin);
  expect(partRes.body.data).toMatchObject({
    price: 25,
    priceSource: "Invoice",
    onHand: 10,
    avgCost: 25,
  });
  const finalPo = await call("get", `/api/purchase-orders/${poId}`, admin);
  expect(finalPo.body.data.stage).toBe("received");

  const issue = await call(
    "post",
    "/api/issue-requests",
    await bearer("store"),
    {
      sku,
      qty: 2,
      customerId: await seedCustomer(),
    },
  );
  expect(issue.status).toBe(201);
  const stored = await call(
    "get",
    `/api/issue-requests/${issue.body.data.id as string}`,
    admin,
  );
  const after = await call("get", `/api/parts/${sku}`, store);
  return {
    requestStatus: issue.body.data.status as string,
    autoReason: (stored.body.data.autoReason ?? null) as string | null,
    part: JSON.stringify(after.body.data),
  };
}

describe("procurement end to end", () => {
  it("should auto-approve a mechanic request on an invoice-priced Essential part", async () => {
    const out = await runFlow("Essential");
    expect(out.requestStatus).toBe("approved");
    expect(out.autoReason).toBe("Normal quantity, value 50 under limit 150");
    expect(JSON.parse(out.part).onHand).toBe(8);
  });

  it("should keep a mechanic request pending on an invoice-priced Vital part", async () => {
    const out = await runFlow("Vital");
    expect(out.requestStatus).toBe("pending");
    expect(out.autoReason).toBeNull();
    expect(JSON.parse(out.part).onHand).toBe(10);
  });
});
