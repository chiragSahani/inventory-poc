import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { withParty } from "../test/route-helpers.js";
import type { Role } from "../types/auth.types.js";

const uid = (): string => new Types.ObjectId().toHexString();

async function bearer(role: Role, id: string = uid()): Promise<string> {
  return `Bearer ${await signToken(id, role)}`;
}

async function seed(stock = 10, price?: number): Promise<void> {
  await Part.create({
    _id: "P-1",
    name: "Bearing",
    criticality: "Essential",
    price,
  });
  await StockMove.create([{ sku: "P-1", qty: stock, type: "receive" }]);
}

// Only the store creates requests through the route. Tests that need a request "from" a mechanic
// (or anyone else) make it as a store user with that person's id, so the data is the same.
async function create(
  token: string,
  body: Record<string, unknown> = { sku: "P-1", qty: 2, machine: "M1" },
): Promise<request.Response> {
  const sub = JSON.parse(
    Buffer.from(token.split(".")[1] ?? "", "base64url").toString(),
  ).sub as string;
  return createRaw(await bearer("store", sub), body);
}

async function createRaw(
  token: string,
  body: Record<string, unknown> = { sku: "P-1", qty: 2, machine: "M1" },
): Promise<request.Response> {
  return request(app)
    .post("/api/issue-requests")
    .set("Authorization", token)
    .send(await withParty(body));
}

describe("POST /api/issue-requests", () => {
  it("should return 201 pending when the store creates a request", async () => {
    await seed();
    const res = await createRaw(await bearer("store"));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      id: "R-0001",
      status: "pending",
      partName: "Bearing",
      stock: 10,
      unusual: false,
      message: "Request R-0001 sent for approval.",
    });
  });

  it.each(["mechanic", "supplier"] as const)(
    "should return 403 and create nothing when a %s tries to create a request",
    async (role) => {
      await seed();
      const res = await createRaw(await bearer(role));
      expect(res.status).toBe(403);
      expect(await IssueRequest.countDocuments()).toBe(0);
    },
  );

  it("should record who the part is for and that it came from the counter", async () => {
    await seed();
    const res = await createRaw(await bearer("store"), {
      sku: "P-1",
      qty: 1,
      department: "Finishing",
    });
    expect(res.status).toBe(201);
    const stored = await IssueRequest.findById("R-0001");
    expect(stored?.requested_by_name).toBe("Finishing");
    expect(stored?.department).toBe("Finishing");
    expect(stored?.channel).toBe("counter");
    const read = await request(app)
      .get("/api/issue-requests/R-0001")
      .set("Authorization", await bearer("admin"));
    expect(read.body.data).toMatchObject({
      requestedByName: "Finishing",
      channel: "counter",
    });
  });

  it.each([
    [{ sku: "P-1", qty: 1 }, "Choose the department this is for."],
    [
      { sku: "P-1", qty: 1, department: "Sales" },
      "Choose a department from the list.",
    ],
  ])(
    "should return 400 when stock out has no valid department",
    async (body, message) => {
      await seed();
      const res = await request(app)
        .post("/api/issue-requests")
        .set("Authorization", await bearer("store"))
        .send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain(message);
      expect(await IssueRequest.countDocuments()).toBe(0);
    },
  );

  it("should return 401 without a token", async () => {
    const res = await request(app)
      .post("/api/issue-requests")
      .send({ sku: "P-1", qty: 1 });
    expect(res.status).toBe(401);
  });

  it.each([
    ["qty 0", { sku: "P-1", qty: 0 }],
    ["qty 2.5", { sku: "P-1", qty: 2.5 }],
    ["missing sku", { qty: 1 }],
    ["extra key", { sku: "P-1", qty: 1, via: "whatsapp" }],
  ])("should return 400 for %s", async (_n, body) => {
    const res = await create(await bearer("mechanic"), body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("should return 404 for an unknown part", async () => {
    const res = await create(await bearer("mechanic"), { sku: "X", qty: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Part not found.");
  });

  it("should return 409 NOT_ENOUGH_STOCK when qty exceeds stock", async () => {
    await seed(3);
    const res = await create(await bearer("mechanic"), { sku: "P-1", qty: 4 });
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: "NOT_ENOUGH_STOCK",
      message: "Only 3 × Bearing available",
    });
  });

  it("should auto-approve a cheap request on a priced part", async () => {
    await seed(10, 5);
    const res = await create(await bearer("mechanic"));
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("approved");
    expect(res.body.data.message).toBe(
      "2 × Bearing approved. Collect from the store.",
    );
  });
});

describe("GET /api/issue-requests", () => {
  it("should scope a mechanic to their own requests", async () => {
    await seed();
    const meId = uid();
    const me = await bearer("mechanic", meId);
    await create(me);
    await create(await bearer("mechanic"));
    const mine = await request(app)
      .get("/api/issue-requests")
      .set("Authorization", me);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0].requestedBy).toBe(meId);
    expect(mine.body.meta.total).toBe(1);

    const all = await request(app)
      .get("/api/issue-requests")
      .set("Authorization", await bearer("store"));
    expect(all.body.data).toHaveLength(2);
    expect(all.body.data[0].id).toBe("R-0002");
  });

  it("should paginate and filter by status", async () => {
    await seed();
    const admin = await bearer("admin");
    for (let i = 0; i < 3; i += 1) await create(admin, { sku: "P-1", qty: 1 });
    const res = await request(app)
      .get("/api/issue-requests?page=2&limit=2")
      .set("Authorization", admin);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3 });

    const none = await request(app)
      .get("/api/issue-requests?status=approved")
      .set("Authorization", admin);
    expect(none.body.data).toEqual([]);
    const pending = await request(app)
      .get("/api/issue-requests?status=pending")
      .set("Authorization", admin);
    expect(pending.body.meta.total).toBe(3);
  });

  it("should return 400 for an unknown status", async () => {
    const res = await request(app)
      .get("/api/issue-requests?status=bogus")
      .set("Authorization", await bearer("admin"));
    expect(res.status).toBe(400);
  });

  it("should return 403 for a supplier", async () => {
    const res = await request(app)
      .get("/api/issue-requests")
      .set("Authorization", await bearer("supplier"));
    expect(res.status).toBe(403);
  });

  it("should return 401 without a token", async () => {
    expect((await request(app).get("/api/issue-requests")).status).toBe(401);
  });
});

describe("GET /api/issue-requests/:id", () => {
  it("should return the request without _id or __v", async () => {
    await seed();
    const me = await bearer("mechanic");
    await create(me);
    const res = await request(app)
      .get("/api/issue-requests/R-0001")
      .set("Authorization", me);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: "R-0001",
      sku: "P-1",
      qty: 2,
      machine: "M1",
      via: "app",
      status: "pending",
      approvals: [],
    });
    expect(res.body.data).not.toHaveProperty("_id");
    expect(res.body.data).not.toHaveProperty("__v");
  });

  it("should return 404 when a mechanic asks for someone else's request", async () => {
    await seed();
    await create(await bearer("mechanic"));
    const res = await request(app)
      .get("/api/issue-requests/R-0001")
      .set("Authorization", await bearer("mechanic"));
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Request R-0001 not found.");
  });

  it("should let a store user read any request", async () => {
    await seed();
    await create(await bearer("mechanic"));
    const res = await request(app)
      .get("/api/issue-requests/R-0001")
      .set("Authorization", await bearer("store"));
    expect(res.status).toBe(200);
  });

  it("should return 404 for an unknown id and 403 for a supplier", async () => {
    const unknown = await request(app)
      .get("/api/issue-requests/R-9999")
      .set("Authorization", await bearer("admin"));
    expect(unknown.status).toBe(404);
    const sup = await request(app)
      .get("/api/issue-requests/R-0001")
      .set("Authorization", await bearer("supplier"));
    expect(sup.status).toBe(403);
  });
});

describe("POST /api/issue-requests/:id/decision", () => {
  it.each(["mechanic", "store", "supplier"] as const)(
    "should return 403 when a %s decides",
    async (role) => {
      const res = await request(app)
        .post("/api/issue-requests/R-0001/decision")
        .set("Authorization", await bearer(role))
        .send({ approve: true });
      expect(res.status).toBe(403);
    },
  );

  it("should return 401 without a token", async () => {
    const res = await request(app)
      .post("/api/issue-requests/R-0001/decision")
      .send({ approve: true });
    expect(res.status).toBe(401);
  });

  it.each([{}, { approve: "yes" }, { approve: true, role: "admin" }])(
    "should return 400 for body %j",
    async (body) => {
      const res = await request(app)
        .post("/api/issue-requests/R-0001/decision")
        .set("Authorization", await bearer("manager"))
        .send(body);
      expect(res.status).toBe(400);
    },
  );

  it("should return 404 for an unknown request", async () => {
    const res = await request(app)
      .post("/api/issue-requests/R-9999/decision")
      .set("Authorization", await bearer("manager"))
      .send({ approve: true });
    expect(res.status).toBe(404);
  });

  it("should reject with one vote and report already_decided after", async () => {
    await seed();
    await create(await bearer("mechanic"));
    const mgr = await bearer("manager");
    const rej = await request(app)
      .post("/api/issue-requests/R-0001/decision")
      .set("Authorization", mgr)
      .send({ approve: false });
    expect(rej.body.data).toEqual({
      id: "R-0001",
      status: "rejected",
      outcome: "rejected",
      message: "Rejected R-0001.",
    });
    const again = await request(app)
      .post("/api/issue-requests/R-0001/decision")
      .set("Authorization", await bearer("admin"))
      .send({ approve: true });
    expect(again.status).toBe(200);
    expect(again.body.data.outcome).toBe("already_decided");
  });

  it("should say the request is already settled when someone approves it again", async () => {
    await seed();
    await create(await bearer("mechanic"));
    const mgr = await bearer("manager");
    const send = (): Promise<request.Response> =>
      request(app)
        .post("/api/issue-requests/R-0001/decision")
        .set("Authorization", mgr)
        .send({ approve: true });
    expect((await send()).body.data.outcome).toBe("approved");
    const second = await send();
    expect(second.body.data.outcome).toBe("already_decided");
    expect(second.body.data.message).toBe(
      "R-0001 is already approved. Nothing changed.",
    );
  });

  it("should hold back an approval when stock has dropped", async () => {
    await seed(5);
    await create(await bearer("mechanic"), { sku: "P-1", qty: 4 });
    await StockMove.create([{ sku: "P-1", qty: -3, type: "adjust" }]);
    const decide = async (role: Role): Promise<request.Response> =>
      request(app)
        .post("/api/issue-requests/R-0001/decision")
        .set("Authorization", await bearer(role))
        .send({ approve: true });
    const res = await decide("manager");
    expect(res.body.data).toMatchObject({
      outcome: "held_back",
      status: "pending",
      message: "Only 2 in stock now. Not approved yet.",
    });
  });

  it("should issue the stock on one approval from a manager or the owner", async () => {
    await seed(10);
    const created = await create(await bearer("mechanic"), {
      sku: "P-1",
      qty: 4,
      machine: "M1",
    });
    expect(created.body.data.status).toBe("pending");

    const decide = async (role: Role): Promise<request.Response> =>
      request(app)
        .post("/api/issue-requests/R-0001/decision")
        .set("Authorization", await bearer(role))
        .send({ approve: true });

    const first = await decide("manager");
    expect(first.body.data).toMatchObject({
      status: "approved",
      outcome: "approved",
    });

    const part = await request(app)
      .get("/api/parts/P-1")
      .set("Authorization", await bearer("store"));
    expect(part.body.data.onHand).toBe(6);

    const fetched = await request(app)
      .get("/api/issue-requests/R-0001")
      .set("Authorization", await bearer("admin"));
    expect(fetched.body.data.status).toBe("approved");
    expect(
      fetched.body.data.approvals.map((a: { role: string }) => a.role),
    ).toEqual(["manager"]);
  });
});

describe("stock in: a delivery the store scans waits for one approval", () => {
  const receipt = (
    token: string,
    body: Record<string, unknown> = { sku: "P-1", qty: 6 },
  ): Promise<request.Response> =>
    createRaw(token, { kind: "receive", ...body });
  const decide = async (
    id: string,
    role: Role,
    approve = true,
  ): Promise<request.Response> =>
    request(app)
      .post(`/api/issue-requests/${id}/decision`)
      .set("Authorization", await bearer(role))
      .send({ approve });
  const onHand = async (): Promise<number> =>
    (
      await request(app)
        .get("/api/parts/P-1")
        .set("Authorization", await bearer("store"))
    ).body.data.onHand;

  it("should wait as a pending receipt, adding nothing to stock until it is approved", async () => {
    await seed(10);
    const res = await receipt(await bearer("store"));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: "pending",
      message: expect.stringContaining("sent for approval"),
    });
    expect(await onHand()).toBe(10);
    expect((await IssueRequest.findById(res.body.data.id))?.kind).toBe(
      "receive",
    );
  });

  it.each(["manager", "admin"] as const)(
    "should add the stock once a %s approves, and say so",
    async (role) => {
      await seed(10);
      const made = await receipt(await bearer("store"));
      const done = await decide(made.body.data.id, role);
      expect(done.body.data).toMatchObject({
        status: "approved",
        outcome: "approved",
        message: `Approved ${made.body.data.id}. 6 added to stock.`,
      });
      expect(await onHand()).toBe(16);
      const moves = await StockMove.find({ sku: "P-1", type: "receive" });
      expect(moves.map((m) => m.qty)).toEqual([10, 6]);
    },
  );

  it("should never auto-approve a receipt, even a small one on a cheap part", async () => {
    await seed(10, 1);
    const res = await receipt(await bearer("store"), { sku: "P-1", qty: 1 });
    expect(res.body.data.status).toBe("pending");
  });

  it("should not need stock on hand, and should not hold back stock for issues", async () => {
    await seed(2);
    await receipt(await bearer("store"), { sku: "P-1", qty: 50 });
    const issue = await createRaw(await bearer("store"), {
      sku: "P-1",
      qty: 2,
    });
    expect(issue.status).toBe(201);
  });

  it("should keep a decline from adding anything, and keep the store from approving", async () => {
    await seed(10);
    const made = await receipt(await bearer("store"));
    expect((await decide(made.body.data.id, "store")).status).toBe(403);
    expect(
      (await decide(made.body.data.id, "manager", false)).body.data.outcome,
    ).toBe("rejected");
    expect(await onHand()).toBe(10);
  });

  it("should take an approved receipt back out within 10 seconds, but not stock that was already issued", async () => {
    await seed(0);
    const made = await receipt(await bearer("store"), { sku: "P-1", qty: 6 });
    const mgr = await bearer("manager");
    await request(app)
      .post(`/api/issue-requests/${made.body.data.id}/decision`)
      .set("Authorization", mgr)
      .send({ approve: true });
    expect(await onHand()).toBe(6);
    await StockMove.create({ sku: "P-1", qty: -4, type: "issue" });
    const blocked = await request(app)
      .post(`/api/requests/${made.body.data.id}/undo`)
      .set("Authorization", mgr);
    expect(blocked.body.error.code).toBe("NOT_ENOUGH_STOCK");
    await StockMove.create({ sku: "P-1", qty: 4, type: "adjust" });
    const undone = await request(app)
      .post(`/api/requests/${made.body.data.id}/undo`)
      .set("Authorization", mgr);
    expect(undone.status).toBe(200);
    expect(await onHand()).toBe(0);
  });

  it("should count the delivery against its purchase order when it is approved", async () => {
    await seed(0);
    const made = await receipt(await bearer("store"), {
      sku: "P-1",
      qty: 6,
      ref: "PO-0007",
    });
    expect(made.status).toBe(201);
    await decide(made.body.data.id, "manager");
    const move = await StockMove.findOne({
      sku: "P-1",
      type: "receive",
      qty: 6,
    });
    expect(move?.ref).toBe("PO-0007");
  });

  it("should list the receipt as stock in on the requests list", async () => {
    await seed(10);
    await receipt(await bearer("store"));
    const list = await request(app)
      .get("/api/requests")
      .set("Authorization", await bearer("manager"));
    expect(list.body.data[0]).toMatchObject({ kind: "receive", qty: 6 });
  });

  it("should refuse a bad order number", async () => {
    await seed(10);
    expect(
      (
        await receipt(await bearer("store"), {
          sku: "P-1",
          qty: 1,
          ref: "nope",
        })
      ).status,
    ).toBe(400);
  });
});

describe("who approves a scan", () => {
  const stock = async (): Promise<number> =>
    (await StockMove.find({ sku: "P-1" })).reduce((sum, m) => sum + m.qty, 0);
  const decide = async (role: Role, id = uid()): Promise<request.Response> =>
    request(app)
      .post("/api/issue-requests/R-0001/decision")
      .set("Authorization", await bearer(role, id))
      .send({ approve: true });

  it("should move stock at once with no approval when the owner issues or receives", async () => {
    await seed();
    const out = await createRaw(await bearer("admin"), { sku: "P-1", qty: 2 });
    expect(out.status).toBe(201);
    expect(out.body.data).toMatchObject({
      status: "approved",
      message: "2 × Bearing issued.",
    });
    expect(await stock()).toBe(8);

    const back = await createRaw(await bearer("admin"), {
      sku: "P-1",
      qty: 5,
      kind: "receive",
    });
    expect(back.body.data).toMatchObject({
      status: "approved",
      message: "5 × Bearing added to stock.",
    });
    expect(await stock()).toBe(13);
    expect((await IssueRequest.findById("R-0002"))?.requested_by_role).toBe(
      "admin",
    );
  });

  it("should send a manager's scan to the owner, and refuse another manager's approval", async () => {
    await seed();
    const made = await createRaw(await bearer("manager"), {
      sku: "P-1",
      qty: 3,
    });
    expect(made.body.data).toMatchObject({
      status: "pending",
      message: "Request R-0001 sent to the owner for approval.",
    });
    expect(await stock()).toBe(10);

    const byManager = await decide("manager");
    expect(byManager.status).toBe(403);
    expect(byManager.body.error.message).toBe(
      "Only the owner approves or declines a manager's request.",
    );

    const byOwner = await decide("admin");
    expect(byOwner.status).toBe(200);
    expect(byOwner.body.data.outcome).toBe("approved");
    expect(await stock()).toBe(7);
  });

  it("should let a manager or the owner approve the store's scan", async () => {
    await seed();
    await createRaw(await bearer("store"), { sku: "P-1", qty: 4 });
    expect((await decide("manager")).body.data.outcome).toBe("approved");
    expect(await stock()).toBe(6);
  });

  it("should let the owner undo their own stock-in within 10 seconds", async () => {
    await seed();
    const owner = uid();
    await createRaw(await bearer("admin", owner), {
      sku: "P-1",
      qty: 5,
      kind: "receive",
    });
    expect(await stock()).toBe(15);
    const undo = await request(app)
      .post("/api/issue-requests/R-0001/undo")
      .set("Authorization", await bearer("admin", owner))
      .send({});
    expect(undo.status).toBe(200);
    expect(await stock()).toBe(10);
  });
});
