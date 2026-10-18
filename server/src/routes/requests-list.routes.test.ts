import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { AppUser } from "../models/AppUser.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { ReorderRequest } from "../models/ReorderRequest.js";
import { StockMove } from "../models/StockMove.js";
import type { Role } from "../types/auth.types.js";

const store = new Types.ObjectId();
const handler = new Types.ObjectId();
const as = async (role: Role, id: Types.ObjectId = store): Promise<string> =>
  `Bearer ${await signToken(id.toHexString(), role)}`;
const get = async (path: string, role: Role = "admin"): Promise<request.Response> =>
  request(app).get(path).set("Authorization", await as(role));

async function part(sku: string, name: string, onHand: number, minStock = 4): Promise<void> {
  await Part.create({ _id: sku, name, min_stock: minStock });
  if (onHand) await StockMove.create({ sku, qty: onHand, type: "receive" });
}

let seq = 0;
async function make(
  sku: string,
  mechanic: string,
  status: string,
  minutesAgo: number,
  extra: object = {},
): Promise<string> {
  seq += 1;
  const id = `R-${String(seq).padStart(4, "0")}`;
  await IssueRequest.collection.insertOne({
    _id: id as never,
    sku,
    qty: 2,
    requested_by: store,
    requested_by_name: mechanic,
    via: "app",
    channel: "counter",
    status,
    unusual: false,
    approvals: [],
    created_at: new Date(Date.now() - minutesAgo * 60_000),
    ...extra,
  });
  return id;
}

async function seed(): Promise<Record<string, string>> {
  seq = 0;
  await part("SP-1", "Brake pad set, front", 10);
  await part("SP-2", "Oil filter", 1);
  await part("SP-3", "Fuel injector seal kit", 0);
  const ids: Record<string, string> = {};
  ids.a = await make("SP-1", "Rahul Verma", "pending", 120);
  ids.b = await make("SP-2", "Imran Khan", "pending", 30);
  ids.c = await make("SP-3", "Rahul Verma", "pending", 60);
  ids.done = await make("SP-1", "Imran Khan", "approved", 600, {
    approvals: [
      { role: "manager", ok: true, user_id: new Types.ObjectId(), decided_at: new Date(Date.now() - 500 * 60_000) },
      { role: "admin", ok: true, user_id: handler, decided_at: new Date(Date.now() - 400 * 60_000) },
    ],
  });
  ids.no = await make("SP-2", "Rahul Verma", "rejected", 700, {
    approvals: [{ role: "admin", ok: false, user_id: handler, reason: "Use another part", decided_at: new Date(Date.now() - 650 * 60_000) }],
  });
  ids.gone = await make("SP-2", "Rahul Verma", "cancelled", 10);
  return ids;
}

const idsOf = (res: request.Response): string[] => res.body.data.map((r: { id: string }) => r.id);

describe("GET /api/requests", () => {
  it("should keep the dashboard's default: the oldest pending requests, limit 4, with the same fields", async () => {
    const ids = await seed();
    const res = await get("/api/requests?status=pending&limit=4");
    expect(idsOf(res)).toEqual([ids.a, ids.c, ids.b]);
    expect(res.body.data[0]).toMatchObject({
      id: ids.a,
      sku: "SP-1",
      partName: "Brake pad set, front",
      mechanic: "Rahul Verma",
      qty: 2,
      approvedBy: [],
    });
    expect(res.body.meta).toMatchObject({ page: 1, limit: 4, total: 3 });
    expect(idsOf(await get("/api/requests"))).toEqual([ids.a, ids.c, ids.b]);
  });

  it("should add stock, reorder level, requester and order state to each row", async () => {
    const ids = await seed();
    await ReorderRequest.create({ sku: "SP-3", qty: 5, requested_by: store, status: "ordered" });
    await ReorderRequest.create({ sku: "SP-2", qty: 5, requested_by: store, status: "open" });
    const rows = (await get("/api/requests")).body.data as Record<string, unknown>[];
    const byId = (id: string): Record<string, unknown> | undefined => rows.find((r) => r.id === id);
    expect(byId(ids.a ?? "")).toMatchObject({ status: "pending", onHand: 10, reorderAt: 4, onOrder: false, requestedById: store.toHexString() });
    expect(byId(ids.b ?? "")).toMatchObject({ onHand: 1, onOrder: false });
    expect(byId(ids.c ?? "")).toMatchObject({ onHand: 0, onOrder: true });
  });

  it("should map the tabs: approved, declined (rejected), all, and never list cancelled requests", async () => {
    const ids = await seed();
    expect(idsOf(await get("/api/requests?status=approved"))).toEqual([ids.done]);
    expect(idsOf(await get("/api/requests?status=declined"))).toEqual([ids.no]);
    const all = await get("/api/requests?status=all&limit=50&sort=newest");
    expect(idsOf(all)).not.toContain(ids.gone);
    expect(all.body.data).toHaveLength(5);
  });

  it("should say who handled a request, when, and why it was declined", async () => {
    const ids = await seed();
    await AppUser.create({ _id: handler, name: "Asha Rao", role: "admin", wa_phone: "+910000000009", password_hash: "x" });
    const approved = (await get("/api/requests?status=approved")).body.data[0];
    expect(approved).toMatchObject({ status: "approved", handledBy: "Asha Rao", handledById: handler.toHexString(), approvedBy: ["manager", "admin"] });
    expect(new Date(approved.handledAt).getTime()).toBeLessThan(Date.now() - 300 * 60_000);
    const declined = (await get("/api/requests?status=declined")).body.data[0];
    expect(declined).toMatchObject({ id: ids.no, status: "declined", reason: "Use another part", handledBy: "Asha Rao" });
    const pending = (await get("/api/requests")).body.data[0];
    expect(pending.handledBy).toBeUndefined();
    expect(pending.handledAt).toBeUndefined();
  });

  it("should use the typed name for counter requests and the user's name otherwise", async () => {
    seq = 0;
    await part("SP-1", "Pad", 5);
    const mechanic = await AppUser.create({ name: "Meera Nair", role: "mechanic", wa_phone: "+910000000008", password_hash: "x" });
    await make("SP-1", "Typed Name", "pending", 20);
    await IssueRequest.collection.insertOne({
      _id: "R-WA" as never, sku: "SP-1", qty: 1, requested_by: mechanic._id, via: "whatsapp", channel: "whatsapp",
      status: "pending", unusual: false, approvals: [], created_at: new Date(Date.now() - 10 * 60_000),
    });
    const names = (await get("/api/requests")).body.data.map((r: { mechanic: string }) => r.mechanic);
    expect(names).toEqual(["Typed Name", "Meera Nair"]);
  });

  it("should search part name, code and mechanic, ignoring case, and treat regex characters as text", async () => {
    const ids = await seed();
    expect(idsOf(await get("/api/requests?q=OIL"))).toEqual([ids.b]);
    expect(idsOf(await get("/api/requests?q=sp-3"))).toEqual([ids.c]);
    expect(idsOf(await get("/api/requests?q=imran"))).toEqual([ids.b]);
    expect(idsOf(await get("/api/requests?q=.*"))).toEqual([]);
  });

  it("should filter by mechanic and list the mechanics for the tab", async () => {
    const ids = await seed();
    const res = await get("/api/requests?mechanic=Imran%20Khan");
    expect(idsOf(res)).toEqual([ids.b]);
    expect(res.body.meta.mechanics).toEqual(["Imran Khan", "Rahul Verma"]);
  });

  it("should sort oldest, newest, by mechanic and by part", async () => {
    const ids = await seed();
    expect(idsOf(await get("/api/requests?sort=newest"))).toEqual([ids.b, ids.c, ids.a]);
    expect(idsOf(await get("/api/requests?sort=mechanic"))).toEqual([ids.b, ids.a, ids.c]);
    expect(idsOf(await get("/api/requests?sort=part"))).toEqual([ids.a, ids.c, ids.b]);
  });

  it("should page the results and report totals per tab regardless of the search", async () => {
    seq = 0;
    await part("SP-1", "Pad", 5);
    for (let i = 0; i < 7; i += 1) await make("SP-1", "Rahul Verma", "pending", 100 - i);
    await make("SP-1", "Rahul Verma", "approved", 5);
    const second = await get("/api/requests?limit=3&page=2");
    expect(second.body.data).toHaveLength(3);
    expect(second.body.meta).toMatchObject({ page: 2, limit: 3, total: 7, totals: { pending: 7, approved: 1, declined: 0, all: 8 } });
    const searched = await get("/api/requests?q=zzz");
    expect(searched.body.meta).toMatchObject({ total: 0, totals: { pending: 7 } });
    expect(searched.body.data).toEqual([]);
  });

  it("should refuse unknown values, an oversized page and non-approvers", async () => {
    expect((await get("/api/requests?status=maybe")).status).toBe(400);
    expect((await get("/api/requests?sort=random")).status).toBe(400);
    expect((await get("/api/requests?limit=500")).status).toBe(400);
    expect((await get("/api/requests?page=0")).status).toBe(400);
    expect((await get("/api/requests", "store")).status).toBe(403);
    expect((await get("/api/requests", "mechanic")).status).toBe(403);
    expect((await request(app).get("/api/requests")).status).toBe(401);
  });

  it("should search and filter by the user's name when the request has no typed name, and page the matches", async () => {
    seq = 0;
    const meena = await AppUser.create({ name: "Meena Das", role: "mechanic", email: "meena@x.io" });
    await part("SP-1", "Brake pad", 5);
    await part("SP-2", "Oil filter", 5);
    const own: string[] = [];
    for (let i = 0; i < 5; i += 1) own.push(await make("SP-1", "ignored", "pending", 100 - i, { requested_by: meena._id, requested_by_name: undefined }));
    await make("SP-2", "Rahul Verma", "pending", 50);
    await make("SP-2", "Rahul Verma", "pending", 40, { requested_by: new Types.ObjectId(), requested_by_name: undefined });

    const first = await get("/api/requests?q=meena&limit=2&page=1&sort=oldest");
    const third = await get("/api/requests?q=MEENA&limit=2&page=3&sort=oldest");
    expect(idsOf(first)).toEqual(own.slice(0, 2));
    expect(idsOf(third)).toEqual(own.slice(4));
    expect(first.body.meta.total).toBe(5);
    expect(first.body.data[0].mechanic).toBe("Meena Das");

    expect((await get("/api/requests?mechanic=Meena%20Das")).body.meta.total).toBe(5);
    expect(idsOf(await get("/api/requests?q=brake&sort=newest&limit=1"))).toEqual([own[4]]);
    expect((await get("/api/requests?q=unknown")).body.meta.total).toBe(1);
    expect((await get("/api/requests?mechanic=Unknown")).body.meta.total).toBe(1);
  });
});
