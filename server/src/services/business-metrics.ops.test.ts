import { Types } from "mongoose";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createLogCapture } from "../test/log-capture.js";

const capture = createLogCapture();

vi.mock("../lib/logger.js", async () => {
  const actual =
    await vi.importActual<typeof import("../lib/logger.js")>(
      "../lib/logger.js",
    );
  return {
    ...actual,
    logger: actual.buildLogger(capture.destination, "debug"),
  };
});

const { app } = await import("../app.js");
const { Part } = await import("../models/Part.js");
const { StockMove } = await import("../models/StockMove.js");
const { Supplier } = await import("../models/Supplier.js");
const { buildXlsx } = await import("../test/sheet-fixtures.js");
const { bearer } = await import("../test/route-helpers.js");
const { metricValue } = await import("../test/metrics-helpers.js");
const { createInvoiceDraft } = await import("./invoice-draft.service.js");
const { postInvoice } = await import("./invoice-posting.service.js");
const { createIssueRequest, decideIssueRequest } =
  await import("./issue-request.service.js");
const { printLabels } = await import("./label.service.js");
const { createPurchaseOrder, transitionPurchaseOrder } =
  await import("./purchase-order.service.js");
const { recordMove } = await import("./stock.service.js");

const uid = (): string => new Types.ObjectId().toHexString();

function eventNames(): string[] {
  return capture.lines().map((l) => String(l.event));
}

async function seedPart(): Promise<void> {
  await Part.create({ _id: "P-1", name: "Bearing", criticality: "Essential" });
}

beforeEach(() => capture.clear());

describe("stock and issue request business metrics", () => {
  it("should count moved units and log stock.move.recorded", async () => {
    await seedPart();
    const before = await metricValue("stock_move_units_total", {
      type: "receive",
    });
    await recordMove({ sku: "P-1", qty: 7, type: "receive", byUser: uid() });
    expect(
      await metricValue("stock_move_units_total", { type: "receive" }),
    ).toBe(before + 7);
    expect(eventNames()).toContain("stock.move.recorded");
  });

  it("should count created, waiting and held_back decisions", async () => {
    await seedPart();
    await StockMove.create([{ sku: "P-1", qty: 5, type: "receive" }]);
    const created = await metricValue("issue_requests_created_total", {
      status: "pending",
    });
    const held = await metricValue("issue_request_decisions_total", {
      outcome: "held_back",
      role: "admin",
    });
    const waiting = await metricValue("issue_request_decisions_total", {
      outcome: "waiting",
      role: "manager",
    });
    const made = await createIssueRequest({
      sku: "P-1",
      qty: 3,
      via: "app",
      requestedBy: uid(),
    });
    await StockMove.create([{ sku: "P-1", qty: -4, type: "adjust" }]);
    const vote = (role: "manager" | "admin") =>
      decideIssueRequest({
        id: made.id,
        role,
        approve: true,
        via: "app",
        userId: uid(),
      });
    await vote("manager");
    await vote("admin");
    expect(
      await metricValue("issue_requests_created_total", { status: "pending" }),
    ).toBe(created + 1);
    expect(
      await metricValue("issue_request_decisions_total", {
        outcome: "waiting",
        role: "manager",
      }),
    ).toBe(waiting + 1);
    expect(
      await metricValue("issue_request_decisions_total", {
        outcome: "held_back",
        role: "admin",
      }),
    ).toBe(held + 1);
    expect(eventNames()).toEqual(
      expect.arrayContaining([
        "issue_request.created",
        "issue_request.decided",
      ]),
    );
  });
});

describe("invoice, import, labels and purchase order metrics", () => {
  it("should count an invoice post once and log invoice.posted", async () => {
    await seedPart();
    const before = await metricValue("invoice_posts_total", {
      outcome: "posted",
    });
    const { draft } = await createInvoiceDraft({
      supplierName: "Acme Tools",
      invoiceNo: "INV-9",
      lines: [{ description: "Bearing", sku: "P-1", qty: 4, rate: 10 }],
      receivedFrom: "app",
    });
    await postInvoice({ id: draft.id, userId: uid() });
    expect(
      await metricValue("invoice_posts_total", { outcome: "posted" }),
    ).toBe(before + 1);
    const posted = capture.lines().filter((l) => l.event === "invoice.posted");
    expect(posted).toHaveLength(1);
    expect(JSON.stringify(posted)).not.toContain("INV-9");
    expect(JSON.stringify(posted)).not.toContain("Acme");
  });

  it("should count import commit rows and carry the request id", async () => {
    const rows = [
      ["Sr", "Name", "Part No", "Qty"],
      [1, "Seal", "S-1", 5],
      [2, "Pin", null, 2],
    ];
    const mapping = { headerRow: 1, fields: { name: 1, partNo: 2, qty: 3 } };
    const adds = await metricValue("parts_import_rows_total", {
      action: "add",
    });
    const res = await request(app)
      .post("/api/parts/import?mode=commit")
      .set("Authorization", await bearer("admin"))
      .field("mapping", JSON.stringify(mapping))
      .attach("file", buildXlsx(rows), "a.xlsx");
    expect(res.status).toBe(200);
    expect(
      await metricValue("parts_import_rows_total", { action: "add" }),
    ).toBe(adds + 2);
    const committed = capture
      .lines()
      .find((l) => l.event === "parts.import.committed");
    expect(committed?.requestId).toBe(res.headers["x-request-id"]);
  });

  it("should count labels by size and log labels.printed", async () => {
    await seedPart();
    const before = await metricValue("labels_rendered_total", {
      size: "thermal",
      marked: "false",
    });
    await printLabels({ skus: ["P-1"], size: "thermal", markPrinted: false });
    expect(
      await metricValue("labels_rendered_total", {
        size: "thermal",
        marked: "false",
      }),
    ).toBe(before + 1);
    expect(eventNames()).toContain("labels.printed");
  });

  it("should count PO create and approve transitions", async () => {
    await seedPart();
    const supplier = await Supplier.create({ name: "Acme" });
    const created = await metricValue("purchase_order_transitions_total", {
      action: "create",
    });
    const approved = await metricValue("purchase_order_transitions_total", {
      action: "approve",
      changed: "true",
    });
    const po = await createPurchaseOrder({
      supplierId: supplier.id as string,
      lines: [{ sku: "P-1", qty: 2 }],
      createdBy: uid(),
    });
    await transitionPurchaseOrder({
      id: po.id,
      action: "approve",
      user: { sub: uid(), role: "admin" },
    });
    expect(
      await metricValue("purchase_order_transitions_total", {
        action: "create",
      }),
    ).toBe(created + 1);
    expect(
      await metricValue("purchase_order_transitions_total", {
        action: "approve",
        changed: "true",
      }),
    ).toBe(approved + 1);
    expect(capture.text()).not.toContain("Acme");
  });
});
