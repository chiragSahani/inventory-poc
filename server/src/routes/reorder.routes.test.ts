import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { AppUser } from "../models/AppUser.js";
import { Part } from "../models/Part.js";
import { ReorderRequest } from "../models/ReorderRequest.js";
import { StockMove } from "../models/StockMove.js";
import type { Role } from "../types/auth.types.js";

const asId = new Types.ObjectId();
const as = async (role: Role, id: Types.ObjectId = asId): Promise<string> =>
  `Bearer ${await signToken(id.toHexString(), role)}`;
const call = async (
  method: "get" | "post" | "patch",
  path: string,
  role: Role,
  body?: object,
): Promise<request.Response> => {
  const req = request(app)[method](path).set("Authorization", await as(role));
  return body ? req.send(body) : req;
};

async function part(onHand = 1, minStock: number | null = 5): Promise<void> {
  await Part.create({ _id: "SP-1", name: "Brake pad set, front", min_stock: minStock ?? undefined });
  if (onHand) await StockMove.create({ sku: "SP-1", qty: onHand, type: "receive" });
}

describe("POST /api/reorders", () => {
  it.each(["store", "manager", "admin"] as const)("should let a %s ask for a reorder", async (role) => {
    await part();
    const res = await call("post", "/api/reorders", role, { sku: "SP-1" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ sku: "SP-1", partName: "Brake pad set, front", status: "open", onHand: 1, reorderAt: 5 });
  });

  it.each(["mechanic", "supplier"] as const)("should return 403 for a %s", async (role) => {
    await part();
    expect((await call("post", "/api/reorders", role, { sku: "SP-1" })).status).toBe(403);
    expect(await ReorderRequest.countDocuments()).toBe(0);
  });

  it("should suggest enough to reach twice the reorder level when no quantity is given", async () => {
    await part(1, 5);
    expect((await call("post", "/api/reorders", "store", { sku: "SP-1" })).body.data.qty).toBe(9);
  });

  it("should suggest 1 when the part has no reorder level, and keep a quantity and note that were given", async () => {
    await part(0, null);
    expect((await call("post", "/api/reorders", "store", { sku: "SP-1" })).body.data.qty).toBe(1);
    await ReorderRequest.deleteMany({});
    const res = await call("post", "/api/reorders", "store", { sku: "SP-1", qty: 24, note: "Customer waiting" });
    expect(res.body.data).toMatchObject({ qty: 24, note: "Customer waiting" });
  });

  it("should return the open request that already exists instead of making another", async () => {
    await part();
    const first = await call("post", "/api/reorders", "store", { sku: "SP-1", qty: 12 });
    const again = await call("post", "/api/reorders", "manager", { sku: "SP-1", qty: 50 });
    expect(again.status).toBe(200);
    expect(again.body.data.id).toBe(first.body.data.id);
    expect(again.body.data.qty).toBe(12);
    expect(await ReorderRequest.countDocuments()).toBe(1);
  });

  it("should make only one request when two arrive at the same time", async () => {
    await part();
    const [a, b] = await Promise.all([
      call("post", "/api/reorders", "store", { sku: "SP-1" }),
      call("post", "/api/reorders", "store", { sku: "SP-1" }),
    ]);
    expect(a.body.data.id).toBe(b.body.data.id);
    expect(await ReorderRequest.countDocuments()).toBe(1);
  });

  it("should return 404 for an unknown part and 400 for bad input", async () => {
    expect((await call("post", "/api/reorders", "store", { sku: "NOPE" })).status).toBe(404);
    expect((await call("post", "/api/reorders", "store", { sku: "SP-1", qty: 0 })).status).toBe(400);
    expect((await call("post", "/api/reorders", "store", { sku: "SP-1", extra: 1 })).status).toBe(400);
  });

  it("should record who asked", async () => {
    await part();
    const user = await AppUser.create({ name: "Sam Store", role: "store", wa_phone: "+910000000001", password_hash: "x" });
    const res = await request(app).post("/api/reorders").set("Authorization", await as("store", user._id)).send({ sku: "SP-1" });
    expect(res.body.data.requestedByName).toBe("Sam Store");
  });
});

describe("GET /api/reorders", () => {
  it("should list open requests by default, newest first, for admin, manager and store", async () => {
    await part();
    await Part.create({ _id: "SP-2", name: "Oil filter" });
    await ReorderRequest.create({ sku: "SP-1", qty: 4, requested_by: asId });
    await new Promise((r) => setTimeout(r, 5));
    await ReorderRequest.create({ sku: "SP-2", qty: 6, requested_by: asId });
    await ReorderRequest.create({ sku: "SP-2", qty: 1, requested_by: asId, status: "dismissed" });
    for (const role of ["admin", "manager", "store"] as const) {
      const res = await call("get", "/api/reorders?status=open", role);
      expect(res.body.data.map((r: { sku: string }) => r.sku)).toEqual(["SP-2", "SP-1"]);
    }
    expect((await call("get", "/api/reorders", "admin")).body.data).toHaveLength(2);
    expect((await call("get", "/api/reorders?status=dismissed", "admin")).body.data).toHaveLength(1);
  });

  it("should refuse a mechanic and an unknown status", async () => {
    expect((await call("get", "/api/reorders", "mechanic")).status).toBe(403);
    expect((await call("get", "/api/reorders?status=maybe", "admin")).status).toBe(400);
  });
});

describe("PATCH /api/reorders/:id", () => {
  const open = async (): Promise<string> => {
    await part();
    return (await ReorderRequest.create({ sku: "SP-1", qty: 4, requested_by: asId }))._id.toString();
  };

  it.each(["admin", "manager"] as const)("should let a %s mark it ordered", async (role) => {
    const id = await open();
    const res = await call("patch", `/api/reorders/${id}`, role, { status: "ordered" });
    expect(res.body.data.status).toBe("ordered");
  });

  it.each(["store", "mechanic", "supplier"] as const)("should return 403 for a %s", async (role) => {
    const id = await open();
    expect((await call("patch", `/api/reorders/${id}`, role, { status: "ordered" })).status).toBe(403);
    expect((await ReorderRequest.findById(id))?.status).toBe("open");
  });

  it("should allow dismissing an open or ordered request, and nothing after that", async () => {
    const id = await open();
    await call("patch", `/api/reorders/${id}`, "admin", { status: "ordered" });
    expect((await call("patch", `/api/reorders/${id}`, "admin", { status: "dismissed" })).body.data.status).toBe("dismissed");
    const again = await call("patch", `/api/reorders/${id}`, "admin", { status: "ordered" });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("REORDER_STATE");
  });

  it("should not let a request be moved to received by hand, and should 404 an unknown id", async () => {
    const id = await open();
    expect((await call("patch", `/api/reorders/${id}`, "admin", { status: "received" })).status).toBe(400);
    expect((await call("patch", `/api/reorders/${new Types.ObjectId()}`, "admin", { status: "ordered" })).status).toBe(404);
    expect((await call("patch", "/api/reorders/not-an-id", "admin", { status: "ordered" })).status).toBe(404);
  });

  it("should let a new request be made once the old one is dismissed", async () => {
    const id = await open();
    await call("patch", `/api/reorders/${id}`, "admin", { status: "dismissed" });
    const res = await call("post", "/api/reorders", "store", { sku: "SP-1" });
    expect(res.status).toBe(201);
    expect(res.body.data.id).not.toBe(id);
  });
});

describe("a receive closes the request", () => {
  it("should mark open and ordered requests received when stock for that part is received", async () => {
    await part();
    await Part.create({ _id: "SP-2", name: "Oil filter" });
    const open = await ReorderRequest.create({ sku: "SP-1", qty: 4, requested_by: asId });
    const ordered = await ReorderRequest.create({ sku: "SP-1", qty: 4, requested_by: asId, status: "ordered" });
    const dismissed = await ReorderRequest.create({ sku: "SP-1", qty: 4, requested_by: asId, status: "dismissed" });
    const other = await ReorderRequest.create({ sku: "SP-2", qty: 4, requested_by: asId });
    const res = await call("post", "/api/parts/SP-1/moves", "manager", { type: "receive", qty: 10 });
    expect(res.status).toBe(201);
    expect((await ReorderRequest.findById(open._id))?.status).toBe("received");
    expect((await ReorderRequest.findById(ordered._id))?.status).toBe("received");
    expect((await ReorderRequest.findById(dismissed._id))?.status).toBe("dismissed");
    expect((await ReorderRequest.findById(other._id))?.status).toBe("open");
  });

  it("should leave requests alone for moves that are not receives", async () => {
    await part();
    const open = await ReorderRequest.create({ sku: "SP-1", qty: 4, requested_by: asId });
    await call("post", "/api/parts/SP-1/moves", "manager", { type: "adjust", qty: 3 });
    expect((await ReorderRequest.findById(open._id))?.status).toBe("open");
  });

  it("should also close the request when a posted invoice receives the part", async () => {
    await part(0);
    const open = await ReorderRequest.create({ sku: "SP-1", qty: 4, requested_by: asId });
    const draft = await call("post", "/api/invoice-drafts", "admin", {
      supplierName: "Bosch",
      invoiceNo: "T-1",
      kind: "tax",
      lines: [{ description: "Pad", sku: "SP-1", qty: 4 }],
    });
    const posted = await call("post", `/api/invoice-drafts/${draft.body.data.draft.id}/post`, "admin", {});
    expect(posted.status).toBe(200);
    expect((await ReorderRequest.findById(open._id))?.status).toBe("received");
  });
});
