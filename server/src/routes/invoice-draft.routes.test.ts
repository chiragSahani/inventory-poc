import { describe, expect, it } from "vitest";

import { InvoiceDraft } from "../models/InvoiceDraft.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import {
  bearer,
  call,
  expectClean,
  roleMatrix,
  seedPart,
  seedSupplier,
} from "../test/route-helpers.js";

const staff = ["admin", "manager", "store"] as const;
const D = "/api/invoice-drafts";
const ID = `${D}/${"a".repeat(24)}`;

describe("role matrix", () => {
  roleMatrix([
    ["post", D, [...staff]],
    ["get", D, [...staff]],
    ["get", ID, [...staff]],
    ["patch", `${ID}/lines/0`, ["admin", "manager"]],
    ["post", `${ID}/reject`, ["admin", "manager"]],
    ["post", `${ID}/post`, ["admin"]],
  ]);
});

type Line = {
  description: string;
  sku?: string | null;
  qty: number;
  rate?: number | null;
};

const matched: Line = { description: "Bearing", sku: "P-1", qty: 10, rate: 25 };

function body(lines: Line[] = [matched], extra: object = {}): object {
  return { supplierName: "Acme Tools", invoiceNo: "INV-1", lines, ...extra };
}

async function make(lines?: Line[], extra: object = {}): Promise<string> {
  const res = await call("post", D, await bearer("admin"), body(lines, extra));
  return res.body.data.draft.id as string;
}

describe("POST /api/invoice-drafts", () => {
  it("should return 201 staged with a ready message", async () => {
    await seedPart();
    const res = await call("post", D, await bearer("admin"), body());
    expect(res.status).toBe(201);
    expect(res.body.data.message).toBe("Invoice INV-1 saved. Ready to post.");
    expect(res.body.data.draft).toMatchObject({
      status: "staged",
      receivedFrom: "app",
      totalBeforeTax: 250,
    });
    expectClean(res.body);
  });

  it("should count unmatched lines in the message", async () => {
    const res = await call(
      "post",
      D,
      await bearer("store"),
      body([{ description: "Belt", qty: 1 }]),
    );
    expect(res.body.data.message).toBe(
      "Invoice INV-1 saved. 1 lines still need a part.",
    );
  });

  it("should mark a second live copy as duplicate", async () => {
    await seedPart();
    await make();
    const res = await call(
      "post",
      D,
      await bearer("admin"),
      body([matched], { supplierName: "  ACME tools " }),
    );
    expect(res.body.data.draft.status).toBe("duplicate");
    expect(res.body.data.message).toContain("Marked as a duplicate.");
  });

  it.each([
    ["rate 0", [{ description: "x", qty: 1, rate: 0 }]],
    ["rate 1.234", [{ description: "x", qty: 1, rate: 1.234 }]],
    ["qty 2.5", [{ description: "x", qty: 2.5 }]],
    ["qty 0", [{ description: "x", qty: 0 }]],
    ["empty lines", []],
    ["unitCost on line", [{ description: "x", qty: 1, unitCost: 2 }]],
    ["price on line", [{ description: "x", qty: 1, price: 2 }]],
  ])("should return 400 for %s", async (_n, lines) => {
    const res = await call(
      "post",
      D,
      await bearer("admin"),
      body(lines as Line[]),
    );
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it.each([
    ["stage", { stage: "posted" }],
    ["status", { status: "posted" }],
    ["price", { price: 1 }],
    ["bad date", { invoiceDate: "2030-13-40" }],
    ["bad gstin", { gstin: "abc" }],
    ["blank number", { invoiceNo: " " }],
  ])("should return 400 for body %s", async (_n, extra) => {
    const res = await call(
      "post",
      D,
      await bearer("admin"),
      body([matched], extra),
    );
    expect(res.status).toBe(400);
  });

  it("should return 404 for an unknown poId or part", async () => {
    await seedPart();
    const token = await bearer("admin");
    const po = await call(
      "post",
      D,
      token,
      body([matched], { poId: "PO-999" }),
    );
    expect(po.status).toBe(404);
    const part = await call(
      "post",
      D,
      token,
      body([{ ...matched, sku: "NOPE" }]),
    );
    expect(part.status).toBe(404);
  });
});

describe("GET /api/invoice-drafts", () => {
  it("should paginate, filter by status, and return one by id", async () => {
    await seedPart();
    const first = await make();
    await make([matched], { invoiceNo: "INV-2" });
    const token = await bearer("manager");
    const page = await call("get", `${D}?limit=1`, token);
    expect(page.body.data).toHaveLength(1);
    expect(page.body.data[0].invoiceNo).toBe("INV-2");
    expect(page.body.meta).toEqual({ page: 1, limit: 1, total: 2 });
    expectClean(page.body);
    const rej = await call("get", `${D}?status=rejected`, token);
    expect(rej.body.meta.total).toBe(0);
    expect((await call("get", `${D}?status=x`, token)).status).toBe(400);
    expect((await call("get", `${D}/${first}`, token)).body.data.id).toBe(
      first,
    );
  });

  it("should return 404 for unknown and non-hex ids", async () => {
    const token = await bearer("admin");
    expect((await call("get", ID, token)).status).toBe(404);
    const res = await call("get", `${D}/nope`, token);
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Invoice not found.");
  });
});

describe("PATCH /api/invoice-drafts/:id/lines/:index", () => {
  it("should match a line to a part", async () => {
    await seedPart();
    const id = await make([{ description: "Belt", qty: 1 }]);
    const res = await call(
      "patch",
      `${D}/${id}/lines/0`,
      await bearer("manager"),
      { sku: "P-1" },
    );
    expect(res.status).toBe(200);
    expect(res.body.data.lines[0].sku).toBe("P-1");
  });

  it.each(["9", "-1", "1.5", "abc"])(
    "should return 404 Line not found for index %s",
    async (i) => {
      await seedPart();
      const id = await make();
      const res = await call(
        "patch",
        `${D}/${id}/lines/${i}`,
        await bearer("manager"),
        { sku: "P-1" },
      );
      expect(res.status).toBe(404);
      expect(res.body.error.message).toBe("Line not found.");
    },
  );

  it("should return 404 for an unknown part and 400 for a bad body", async () => {
    await seedPart();
    const id = await make();
    const token = await bearer("manager");
    expect(
      (await call("patch", `${D}/${id}/lines/0`, token, { sku: "NOPE" }))
        .status,
    ).toBe(404);
    expect((await call("patch", `${D}/${id}/lines/0`, token, {})).status).toBe(
      400,
    );
    expect(
      (await call("patch", `${D}/${id}/lines/0`, token, { sku: "P-1", qty: 9 }))
        .status,
    ).toBe(400);
  });

  it("should return 409 INVOICE_NOT_STAGED after posting", async () => {
    await seedPart();
    const id = await make();
    await call("post", `${D}/${id}/post`, await bearer("admin"));
    const res = await call(
      "patch",
      `${D}/${id}/lines/0`,
      await bearer("manager"),
      { sku: null },
    );
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVOICE_NOT_STAGED");
  });
});

describe("POST /api/invoice-drafts/:id/reject", () => {
  it("should reject once, then report a repeat as unchanged", async () => {
    await seedPart();
    const id = await make();
    const token = await bearer("manager");
    const first = await call("post", `${D}/${id}/reject`, token);
    expect(first.body.data).toMatchObject({
      changed: true,
      message: "Invoice INV-1 rejected.",
    });
    expect(first.body.data.draft.status).toBe("rejected");
    const again = await call("post", `${D}/${id}/reject`, token);
    expect(again.status).toBe(200);
    expect(again.body.data.changed).toBe(false);
    expect((await Part.findById("P-1"))?.price).toBeUndefined();
    expectClean(first.body);
  });

  it("should return 409 when rejecting a posted draft", async () => {
    await seedPart();
    const id = await make();
    await call("post", `${D}/${id}/post`, await bearer("admin"));
    const res = await call("post", `${D}/${id}/reject`, await bearer("admin"));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVOICE_NOT_STAGED");
  });
});

describe("POST /api/invoice-drafts/:id/post", () => {
  it("should post, set the price, and no-op on repeat", async () => {
    await seedPart();
    const id = await make();
    const token = await bearer("admin");
    const res = await call("post", `${D}/${id}/post`, token);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      id,
      status: "posted",
      outcome: "posted",
      units: 10,
      message: "Posted: 10 units into stock.",
    });
    const part = await Part.findById("P-1");
    expect(Number(part?.price?.toString())).toBe(25);
    expect(part?.price_source).toBe("Invoice");
    const again = await call("post", `${D}/${id}/post`, token);
    expect(again.status).toBe(200);
    expect(again.body.data.outcome).toBe("already_posted");
    expect(await StockMove.countDocuments({ type: "receive" })).toBe(1);
  });

  it("should return 409 UNMATCHED_LINES and change nothing", async () => {
    await seedPart();
    const id = await make([matched, { description: "Belt", qty: 1 }]);
    const res = await call("post", `${D}/${id}/post`, await bearer("admin"));
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: "UNMATCHED_LINES",
      message: 'Line "Belt" is not matched to a part yet.',
    });
    expect(await StockMove.countDocuments()).toBe(0);
    expect((await Part.findById("P-1"))?.price).toBeUndefined();
  });

  it("should return 409 INVOICE_NOT_STAGED for rejected and duplicate drafts", async () => {
    await seedPart();
    const token = await bearer("admin");
    const first = await make();
    await make();
    await call("post", `${D}/${first}/reject`, token);
    const rej = await call("post", `${D}/${first}/post`, token);
    expect(rej.body.error.code).toBe("INVOICE_NOT_STAGED");
    expect(rej.body.error.message).toBe(
      "Invoice INV-1 is rejected. Nothing changed.",
    );
    await make([matched], { invoiceNo: "INV-9" });
    await make([matched], { invoiceNo: "INV-9" });
    const list = await call("get", `${D}?status=duplicate`, token);
    const res = await call("post", `${D}/${list.body.data[0].id}/post`, token);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVOICE_NOT_STAGED");
  });

  it("should return 409 INVOICE_DUPLICATE when another copy is already posted", async () => {
    await seedPart();
    const doc = {
      supplier_name: "Acme Tools",
      supplier_name_lc: "acme tools",
      invoice_no: "INV-1",
      received_from: "app",
      lines: [{ description: "Bearing", sku: "P-1", qty: 1 }],
      total_before_tax: "0",
    };
    const [a, b] = await InvoiceDraft.create([doc, doc]);
    const token = await bearer("admin");
    expect((await call("post", `${D}/${a?.id}/post`, token)).status).toBe(200);
    const res = await call("post", `${D}/${b?.id}/post`, token);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVOICE_DUPLICATE");
    expect((await InvoiceDraft.findById(b?.id))?.status).toBe("duplicate");
    expect(await StockMove.countDocuments()).toBe(1);
  });

  it("should return 404 for an unknown draft", async () => {
    const res = await call("post", `${ID}/post`, await bearer("admin"));
    expect(res.status).toBe(404);
  });

  it("should receive the linked PO, and 409 PO_STAGE_CONFLICT for a draft PO", async () => {
    await seedPart();
    const sid = await seedSupplier();
    const admin = await bearer("admin");
    const mk = async (): Promise<string> =>
      (
        await call("post", "/api/purchase-orders", admin, {
          supplierId: sid,
          lines: [{ sku: "P-1", qty: 1 }],
        })
      ).body.data.id;
    const po1 = await mk();
    const po2 = await mk();
    await call("post", `/api/purchase-orders/${po1}/approve`, admin);
    const ok = await make([matched], { poId: po1, invoiceNo: "A" });
    const bad = await make([matched], { poId: po2, invoiceNo: "B" });
    const good = await call("post", `${D}/${ok}/post`, admin);
    expect(good.body.data.poId).toBe(po1);
    expect((await PurchaseOrder.findById(po1))?.stage).toBe("received");
    const res = await call("post", `${D}/${bad}/post`, admin);
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: "PO_STAGE_CONFLICT",
      message: `${po2} can't be received now.`,
    });
    expect(await StockMove.countDocuments()).toBe(1);
  });
});

describe("money masking", () => {
  it("should drop the rate a storekeeper types when creating a draft", async () => {
    await seedPart();
    const res = await call("post", D, await bearer("store"), body());
    expect(res.status).toBe(201);
    const stored = await InvoiceDraft.findById(res.body.data.draft.id).lean();
    expect(stored?.lines[0].rate).toBeFalsy();
    expect(JSON.stringify(res.body)).not.toMatch(/"rate"|totalBeforeTax/);
  });

  it("should hide rates and totals from a manager and show them to the owner when reading a draft", async () => {
    await seedPart();
    const id = await make();
    const mgr = await call("get", `${D}/${id}`, await bearer("manager"));
    const owner = await call("get", `${D}/${id}`, await bearer("admin"));
    expect(JSON.stringify(mgr.body.data)).not.toMatch(/"rate"|totalBeforeTax/);
    expect(owner.body.data.totalBeforeTax).toBe(250);
    expect(owner.body.data.lines[0].rate).toBe(25);
  });

  it("should return 403 when a storekeeper matches a line", async () => {
    const res = await call("patch", `${ID}/lines/0`, await bearer("store"), { sku: "P-1" });
    expect(res.status).toBe(403);
  });
});
