import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { AppUser } from "../models/AppUser.js";
import { InvoiceDraft } from "../models/InvoiceDraft.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import type { Role } from "../types/auth.types.js";

const uid = (): string => new Types.ObjectId().toHexString();
const adminId = uid();
const managerId = uid();

async function bearer(role: Role, id: string = uid()): Promise<string> {
  return `Bearer ${await signToken(id, role)}`;
}
const admin = (): Promise<string> => bearer("admin", adminId);
const manager = (): Promise<string> => bearer("manager", managerId);

async function stock(
  sku: string,
  name: string,
  onHand: number,
  minStock?: number,
): Promise<void> {
  await Part.create({
    _id: sku,
    name,
    min_stock: minStock,
    category: "Brakes",
  });
  if (onHand !== 0)
    await StockMove.create({ sku, qty: onHand, type: "receive" });
}

async function mechanic(name: string): Promise<string> {
  const user = await AppUser.create({
    name,
    role: "mechanic",
    wa_phone: `+91${Math.floor(Math.random() * 1e9)}`,
    password_hash: "x",
  });
  return user._id.toString();
}

async function pending(
  id: string,
  sku: string,
  qty: number,
  by: string,
  ageMs = 0,
): Promise<void> {
  await IssueRequest.create({
    _id: id,
    sku,
    qty,
    requested_by: by,
    via: "app",
    created_at: new Date(Date.now() - ageMs),
  });
}

const get = async (path: string, token?: string): Promise<request.Response> =>
  request(app)
    .get(path)
    .set("Authorization", token ?? (await admin()));
const post = async (
  path: string,
  token: string,
  body: object = {},
): Promise<request.Response> =>
  request(app).post(path).set("Authorization", token).send(body);

describe("dashboard access", () => {
  it.each([
    "/api/dashboard/summary",
    "/api/requests",
    "/api/stock/low",
    "/api/movements",
    "/api/invoices",
  ])(
    "should return 401 without a token and 403 for a mechanic on %s",
    async (path) => {
      expect((await request(app).get(path)).status).toBe(401);
      expect((await get(path, await bearer("mechanic"))).status).toBe(403);
    },
  );

  it("should let a manager read the summary", async () => {
    expect((await get("/api/dashboard/summary", await manager())).status).toBe(
      200,
    );
  });
});

describe("GET /api/dashboard/summary", () => {
  it("should count requests, low stock, out of stock, parts, categories and unprinted labels", async () => {
    await stock("A", "Pad", 0, 5);
    await stock("B", "Belt", 3, 5);
    await stock("C", "Oil", 50, 5);
    await Part.updateOne(
      { _id: "C" },
      { printed_at: new Date(), category: "Fluids" },
    );
    const by = await mechanic("Rahul Verma");
    await pending("R-0001", "A", 1, by, 3_600_000);
    await pending("R-0002", "B", 1, by);

    const res = await get("/api/dashboard/summary");
    expect(res.body.data).toMatchObject({
      pendingRequests: 2,
      lowStock: 2,
      outOfStock: 1,
      parts: 3,
      categories: 2,
      labelsToPrint: 2,
      newPartsForLabels: 2,
    });
    expect(new Date(res.body.data.oldestPendingAt).getTime()).toBeLessThan(
      Date.now() - 3_000_000,
    );
  });

  it("should return zeros and a null oldest date when the store is empty", async () => {
    const res = await get("/api/dashboard/summary");
    expect(res.body.data).toEqual({
      pendingRequests: 0,
      oldestPendingAt: null,
      lowStock: 0,
      outOfStock: 0,
      parts: 0,
      categories: 0,
      labelsToPrint: 0,
      newPartsForLabels: 0,
    });
  });
});

describe("GET /api/requests", () => {
  it("should list pending requests oldest first with part and mechanic names", async () => {
    await stock("A", "Brake pad set, front", 10, 2);
    const by = await mechanic("Rahul Verma");
    await pending("R-0002", "A", 2, by);
    await pending("R-0001", "A", 1, by, 60_000);
    const res = await get("/api/requests?status=pending&limit=1");
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      id: "R-0001",
      partName: "Brake pad set, front",
      mechanic: "Rahul Verma",
      qty: 1,
      approvedBy: [],
    });
    expect(res.body.meta.total).toBe(2);
  });
});

describe("GET /api/stock/low", () => {
  it("should sort out of stock first, then by on hand against reorder level, and skip parts with no level", async () => {
    await stock("OK", "Fine", 40, 5);
    await stock("NONE", "No level", 0);
    await stock("L2", "Half", 3, 6);
    await stock("L1", "Almost gone", 1, 10);
    await stock("OUT", "Empty", 0, 4);
    const res = await get("/api/stock/low?limit=3");
    expect(res.body.data.map((r: { sku: string }) => r.sku)).toEqual([
      "OUT",
      "L1",
      "L2",
    ]);
    expect(res.body.data[0]).toEqual({
      sku: "OUT",
      name: "Empty",
      onHand: 0,
      reorderAt: 4,
    });
    expect(res.body.meta.total).toBe(3);
  });
});

describe("GET /api/movements", () => {
  it("should list recent issues and receipts with names and ignore other move types", async () => {
    await stock("A", "Pad", 0, 1);
    const by = await mechanic("Rahul Verma");
    await StockMove.create([
      { sku: "A", qty: 24, type: "receive" },
      { sku: "A", qty: -2, type: "issue", by_user: by },
      { sku: "A", qty: 5, type: "adjust" },
    ]);
    const res = await get("/api/movements?limit=3");
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]).toMatchObject({
      kind: "issued",
      partName: "Pad",
      who: "Rahul Verma",
      qty: 2,
    });
    expect(res.body.data[1]).toMatchObject({ kind: "received", qty: 24 });
  });
});

describe("GET /api/invoices", () => {
  const draft = (
    no: string,
    kind: string,
    extra: object = {},
  ): Promise<unknown> =>
    InvoiceDraft.create({
      supplier_name: "Bosch",
      supplier_name_lc: "bosch",
      invoice_no: no,
      kind,
      lines: [{ description: "x", qty: 1 }],
      ...extra,
    });

  it("should list unread staged invoices with their kind and total", async () => {
    await draft("T-1", "tax");
    await draft("P-1", "proforma");
    await draft("T-2", "tax", { read_at: new Date() });
    await draft("T-3", "tax", { status: "posted" });
    const res = await get("/api/invoices?unread=true&limit=3");
    expect(
      res.body.data.map((i: { number: string }) => i.number).sort(),
    ).toEqual(["P-1", "T-1"]);
    expect(
      res.body.data.find((i: { number: string }) => i.number === "P-1").kind,
    ).toBe("proforma");
    expect(res.body.meta.total).toBe(2);
  });

  it("should list every invoice that is not rejected when unread is false", async () => {
    await draft("T-1", "tax");
    await draft("T-2", "unknown", { status: "posted" });
    await draft("T-3", "tax", { status: "rejected" });
    const res = await get("/api/invoices?unread=false&limit=50");
    expect(res.body.data).toHaveLength(2);
  });
});

describe("request decisions", () => {
  async function waitingForSecondVote(): Promise<string> {
    await stock("A", "Pad", 10, 2);
    const by = await mechanic("Rahul Verma");
    await pending("R-0001", "A", 2, by);
    return manager();
  }

  it("should wait for the other approver after one approval and show who approved", async () => {
    const mgr = await waitingForSecondVote();
    const res = await post("/api/requests/R-0001/approve", mgr);
    expect(res.body.data).toMatchObject({
      outcome: "waiting",
      status: "pending",
    });
    const list = await get("/api/requests");
    expect(list.body.data[0].approvedBy).toEqual(["manager"]);
  });

  it("should issue the stock when the second role approves, then restore it with a reversal on undo", async () => {
    const mgr = await waitingForSecondVote();
    await post("/api/requests/R-0001/approve", mgr);
    const approved = await post("/api/requests/R-0001/approve", await admin());
    expect(approved.body.data.outcome).toBe("approved");
    expect(
      await StockMove.aggregate([
        { $group: { _id: null, t: { $sum: "$qty" } } },
      ]),
    ).toEqual([{ _id: null, t: 8 }]);

    const undone = await post("/api/requests/R-0001/undo", await admin());
    expect(undone.status).toBe(200);
    expect((await IssueRequest.findById("R-0001"))?.status).toBe("pending");
    const moves = await StockMove.find({ sku: "A" }).sort({ _id: 1 });
    expect(moves.map((m) => [m.type, m.qty])).toEqual([
      ["receive", 10],
      ["issue", -2],
      ["reversal", 2],
    ]);
    expect(
      (await IssueRequest.findById("R-0001"))?.approvals.map((a) => a.role),
    ).toEqual(["manager"]);

    const again = await post("/api/requests/R-0001/undo", await admin());
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("UNDO_EXPIRED");
  });

  it("should take back a single waiting vote on undo", async () => {
    const mgr = await waitingForSecondVote();
    await post("/api/requests/R-0001/approve", mgr);
    expect((await post("/api/requests/R-0001/undo", mgr)).status).toBe(200);
    expect((await IssueRequest.findById("R-0001"))?.approvals).toHaveLength(0);
  });

  it("should refuse to undo another person's vote or one older than 10 seconds", async () => {
    const mgr = await waitingForSecondVote();
    await post("/api/requests/R-0001/approve", mgr);
    expect(
      (await post("/api/requests/R-0001/undo", await admin())).status,
    ).toBe(409);
    await IssueRequest.updateOne(
      { _id: "R-0001" },
      { $set: { "approvals.0.decided_at": new Date(Date.now() - 11_000) } },
    );
    expect((await post("/api/requests/R-0001/undo", mgr)).status).toBe(409);
  });

  it("should reject with a reason and let the vote be undone", async () => {
    await waitingForSecondVote();
    const res = await post("/api/requests/R-0001/decline", await admin(), {
      reason: "Not needed",
    });
    expect(res.body.data).toMatchObject({
      outcome: "rejected",
      status: "rejected",
    });
    expect((await IssueRequest.findById("R-0001"))?.approvals[0]?.reason).toBe(
      "Not needed",
    );
    expect(
      (await post("/api/requests/R-0001/undo", await admin())).status,
    ).toBe(200);
    expect((await IssueRequest.findById("R-0001"))?.status).toBe("pending");
  });

  it("should return 400 for an unknown field on decline and 404 for a missing request", async () => {
    expect(
      (await post("/api/requests/R-0001/decline", await admin(), { nope: 1 }))
        .status,
    ).toBe(400);
    expect(
      (await post("/api/requests/R-9999/approve", await admin())).status,
    ).toBe(404);
  });
});

describe("proforma invoices", () => {
  it("should never post a proforma to stock", async () => {
    await Part.create({ _id: "A", name: "Pad" });
    const created = await post("/api/invoice-drafts", await admin(), {
      supplierName: "Bosch",
      invoiceNo: "PF-1",
      kind: "proforma",
      lines: [{ description: "Pad", sku: "A", qty: 2 }],
    });
    expect(created.status).toBe(201);
    const res = await post(
      `/api/invoice-drafts/${created.body.data.draft.id}/post`,
      await admin(),
    );
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PROFORMA_NOT_POSTABLE");
    expect(await StockMove.countDocuments({ sku: "A" })).toBe(0);
  });
});
