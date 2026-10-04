import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import type { Role } from "../types/auth.types.js";

const me = new Types.ObjectId();
const other = new Types.ObjectId();
const as = async (role: Role, id: Types.ObjectId = me): Promise<string> =>
  `Bearer ${await signToken(id.toHexString(), role)}`;
const get = async (path: string, role: Role = "store"): Promise<request.Response> =>
  request(app).get(path).set("Authorization", await as(role));
const yesterday = (): Date => new Date(Date.now() - 36 * 3_600_000);

async function seed(): Promise<void> {
  await Part.create({ _id: "SP-1", name: "Brake pad set, front" });
  await Part.create({ _id: "SP-2", name: "Oil filter" });
}
const issue = (id: string, by: Types.ObjectId, status: string, extra: object = {}): Promise<unknown> =>
  IssueRequest.create({ _id: id, sku: "SP-1", qty: 2, requested_by: by, via: "app", status, requested_by_name: "Rahul Verma", ...extra });

describe("GET /api/movements?by=me&since=today", () => {
  it("should list my receives and my waiting or approved issues today, newest first", async () => {
    await seed();
    await StockMove.create({ sku: "SP-2", qty: 24, type: "receive", by_user: me });
    await issue("R-0001", me, "approved");
    await new Promise((r) => setTimeout(r, 5));
    await issue("R-0002", me, "pending");
    const res = await get("/api/movements?by=me&since=today");
    expect(res.status).toBe(200);
    expect(res.body.data.map((m: { id: string }) => m.id).slice(0, 2)).toEqual(["R-0002", "R-0001"]);
    expect(res.body.data).toHaveLength(3);
    expect(res.body.data.find((m: { id: string }) => m.id === "R-0002")).toMatchObject({
      kind: "issued",
      pending: true,
      partName: "Brake pad set, front",
      who: "Rahul Verma",
      qty: 2,
    });
    expect(res.body.data.find((m: { kind: string }) => m.kind === "received")).toMatchObject({
      pending: false,
      partName: "Oil filter",
      who: "you",
      qty: 24,
    });
  });

  it("should leave out other people's work, older work, cancelled or rejected issues, and undone receives", async () => {
    await seed();
    await StockMove.create({ sku: "SP-2", qty: 5, type: "receive", by_user: other });
    await issue("R-0001", other, "approved");
    await issue("R-0002", me, "cancelled");
    await issue("R-0003", me, "rejected");
    await issue("R-0004", me, "approved");
    await IssueRequest.collection.updateOne({ _id: "R-0004" as never }, { $set: { created_at: yesterday() } });
    const [kept, undone] = await StockMove.create([
      { sku: "SP-2", qty: 3, type: "receive", by_user: me },
      { sku: "SP-2", qty: 9, type: "receive", by_user: me },
    ]);
    await StockMove.create({ sku: "SP-2", qty: -9, type: "reversal", by_user: me, reverses: undone?._id });
    const old = await StockMove.create({ sku: "SP-2", qty: 7, type: "receive", by_user: me });
    await StockMove.collection.updateOne({ _id: old._id }, { $set: { created_at: yesterday() } });

    const res = await get("/api/movements?by=me&since=today");
    expect(res.body.data.map((m: { id: string }) => m.id)).toEqual([kept?._id.toString()]);
  });

  it("should respect limit and let admin and manager ask for their own day", async () => {
    await seed();
    await issue("R-0001", me, "approved");
    await issue("R-0002", me, "approved");
    expect((await get("/api/movements?by=me&since=today&limit=1")).body.data).toHaveLength(1);
    expect((await get("/api/movements?by=me&since=today", "admin")).status).toBe(200);
    expect((await get("/api/movements?by=me&since=today", "manager")).status).toBe(200);
  });

  it("should refuse a mechanic, the shared feed for the store, and by=me without since", async () => {
    expect((await get("/api/movements?by=me&since=today", "mechanic")).status).toBe(403);
    expect((await get("/api/movements?limit=3", "store")).status).toBe(403);
    expect((await get("/api/movements?by=me")).status).toBe(400);
    expect((await get("/api/movements?limit=50", "admin")).status).toBe(400);
  });

  it("should keep the dashboard feed for admin as before", async () => {
    await seed();
    await StockMove.create({ sku: "SP-2", qty: 24, type: "receive", by_user: other });
    const res = await get("/api/movements?limit=3", "admin");
    expect(res.body.data[0]).toMatchObject({ kind: "received", qty: 24 });
  });
});
