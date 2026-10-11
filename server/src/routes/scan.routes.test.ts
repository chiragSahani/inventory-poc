import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { AppUser } from "../models/AppUser.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { seedCustomer } from "../test/route-helpers.js";
import type { Role } from "../types/auth.types.js";

const storeId = new Types.ObjectId().toHexString();
const bearer = async (role: Role, id: string = storeId): Promise<string> =>
  `Bearer ${await signToken(id, role)}`;

async function part(onHand = 10, extra: object = {}): Promise<void> {
  await Part.create({ _id: "SP-0001", name: "Brake pad set, front", rack: "R2-B4", min_stock: 4, ...extra });
  if (onHand) await StockMove.create({ sku: "SP-0001", qty: onHand, type: "receive" });
}
const get = async (path: string, role: Role = "store"): Promise<request.Response> =>
  request(app).get(path).set("Authorization", await bearer(role));
const post = async (path: string, body: object = {}, role: Role = "store", id: string = storeId): Promise<request.Response> =>
  request(app).post(path).set("Authorization", await bearer(role, id)).send(body);
const someoneElse = new Types.ObjectId().toHexString();

describe("GET /api/parts/by-code/:code", () => {
  it("should return the part with stock, rack and reorder level", async () => {
    await part(7);
    const res = await get("/api/parts/by-code/SP-0001");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      sku: "SP-0001",
      name: "Brake pad set, front",
      rack: "R2-B4",
      category: null,
      onHand: 7,
      reorderAt: 4,
      tracking: "bulk",
      pendingRequests: [],
    });
  });

  it("should match a lowercase scan and the manufacturer part number", async () => {
    await part(1, { part_no: "BP-1042" });
    expect((await get("/api/parts/by-code/sp-0001")).body.data.sku).toBe("SP-0001");
    expect((await get("/api/parts/by-code/bp-1042")).body.data.sku).toBe("SP-0001");
  });

  it("should list pending requests for the part with the mechanic's name", async () => {
    await part(5);
    const user = await AppUser.create({ name: "Rahul Verma", role: "mechanic", wa_phone: "+919000000001", password_hash: "x" });
    await IssueRequest.create({ _id: "R-0001", sku: "SP-0001", qty: 2, requested_by: user._id, via: "app" });
    const res = await get("/api/parts/by-code/SP-0001");
    expect(res.body.data.pendingRequests).toEqual([{ id: "R-0001", mechanic: "Rahul Verma", qty: 2 }]);
  });

  it("should return 404 for an unknown code and 401 without a token", async () => {
    const res = await get("/api/parts/by-code/ACC-XX-0001");
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("No part has the code ACC-XX-0001.");
    expect((await request(app).get("/api/parts/by-code/SP-0001")).status).toBe(401);
  });

  it("should treat regex characters in a code as plain text", async () => {
    await part();
    expect((await get("/api/parts/by-code/.*")).status).toBe(404);
  });
});

describe("GET /api/users?role=mechanic", () => {
  it("should list active mechanics only, by name", async () => {
    const make = (name: string, role: string, phone: string, active = true): Promise<unknown> =>
      AppUser.create({ name, role, wa_phone: phone, password_hash: "x", active });
    await make("Zed", "mechanic", "+911");
    await make("Asha", "mechanic", "+912");
    await make("Gone", "mechanic", "+913", false);
    await make("Boss", "admin", "+914");
    const res = await get("/api/users?role=mechanic");
    expect(res.body.data.map((u: { name: string }) => u.name)).toEqual(["Asha", "Zed"]);
  });

  it("should refuse other roles in the filter and mechanics as callers", async () => {
    expect((await get("/api/users?role=admin")).status).toBe(400);
    expect((await get("/api/users?role=mechanic", "mechanic")).status).toBe(403);
  });
});

describe("issue request for a customer, and undo", () => {
  it("should store who the part is for", async () => {
    await part(10, { criticality: "Vital" });
    const res = await post("/api/issue-requests", { sku: "SP-0001", qty: 2, customerId: await seedCustomer("Rahul Verma") });
    expect(res.status).toBe(201);
    expect((await IssueRequest.findById(res.body.data.id))?.requested_by_name).toBe("Rahul Verma");
  });

  it("should cancel a pending request on undo", async () => {
    await part(10, { criticality: "Vital" });
    const made = await post("/api/issue-requests", { sku: "SP-0001", qty: 2, customerId: await seedCustomer() });
    const res = await post(`/api/issue-requests/${made.body.data.id}/undo`);
    expect(res.body.data).toMatchObject({ status: "cancelled" });
    expect((await IssueRequest.findById(made.body.data.id))?.status).toBe("cancelled");
  });

  it("should reverse an auto-approved issue on undo, once", async () => {
    await part(10, { price: "50.00" });
    const made = await post("/api/issue-requests", { sku: "SP-0001", qty: 2, customerId: await seedCustomer() });
    expect(made.body.data.status).toBe("approved");
    expect((await post(`/api/issue-requests/${made.body.data.id}/undo`)).status).toBe(200);
    const moves = await StockMove.find({ sku: "SP-0001" }).sort({ _id: 1 });
    expect(moves.map((m) => [m.type, m.qty])).toEqual([["receive", 10], ["issue", -2], ["reversal", 2]]);
    expect((await post(`/api/issue-requests/${made.body.data.id}/undo`)).status).toBe(409);
  });

  it("should refuse undo after 10 seconds or for another person's request", async () => {
    await part(10, { criticality: "Vital" });
    const made = await post("/api/issue-requests", { sku: "SP-0001", qty: 1, customerId: await seedCustomer() });
    const other = await post(`/api/issue-requests/${made.body.data.id}/undo`, {}, "store", someoneElse);
    expect(other.status).toBe(404);
    await IssueRequest.collection.updateOne({ _id: made.body.data.id }, { $set: { created_at: new Date(Date.now() - 11_000) } });
    const late = await post(`/api/issue-requests/${made.body.data.id}/undo`);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe("UNDO_EXPIRED");
  });
});

describe("receive and undo", () => {
  const receive = (qty: number): Promise<request.Response> =>
    post("/api/parts/SP-0001/moves", { type: "receive", qty }, "admin");

  it("should reverse a receive within 10 seconds, once", async () => {
    await part(0);
    const done = await receive(24);
    const undo = await post(`/api/parts/SP-0001/moves/${done.body.data.id}/undo`, {}, "admin");
    expect(undo.status).toBe(200);
    expect(undo.body.data.onHand).toBe(0);
    expect((await post(`/api/parts/SP-0001/moves/${done.body.data.id}/undo`, {}, "admin")).status).toBe(409);
  });

  it("should refuse when some of it has been issued, when late, and for another user", async () => {
    await part(0);
    const done = await receive(5);
    await StockMove.create({ sku: "SP-0001", qty: -3, type: "issue" });
    const blocked = await post(`/api/parts/SP-0001/moves/${done.body.data.id}/undo`, {}, "admin");
    expect(blocked.body.error.code).toBe("NOT_ENOUGH_STOCK");
    await StockMove.create({ sku: "SP-0001", qty: 3, type: "adjust" });
    expect((await post(`/api/parts/SP-0001/moves/${done.body.data.id}/undo`, {}, "admin", someoneElse)).status).toBe(409);
    await StockMove.collection.updateOne({ _id: new Types.ObjectId(done.body.data.id) }, { $set: { created_at: new Date(Date.now() - 11_000) } });
    expect((await post(`/api/parts/SP-0001/moves/${done.body.data.id}/undo`, {}, "admin")).status).toBe(409);
  });
});
