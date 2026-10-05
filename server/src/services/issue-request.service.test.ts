import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { Setting } from "../models/Setting.js";
import { StockMove } from "../models/StockMove.js";
import type { VoterRole } from "../types/issue-request.types.js";
import {
  createIssueRequest,
  decideIssueRequest,
  formatRequestId,
  isUnusual,
  shouldAutoApprove,
} from "./issue-request.service.js";
import { getStockOnHand } from "./stock.service.js";

const DAY = 86_400_000;
const uid = (): string => new Types.ObjectId().toHexString();

async function seedPart(
  opts: {
    price?: number;
    criticality?: "Vital" | "Essential" | "Desirable";
    stock?: number;
  } = {},
): Promise<void> {
  await Part.create({
    _id: "P-1",
    name: "Bearing",
    criticality: opts.criticality ?? "Essential",
    price: opts.price,
  });
  if (opts.stock)
    await StockMove.create([{ sku: "P-1", qty: opts.stock, type: "receive" }]);
}

async function seedIssues(qty: number, daysAgo: number): Promise<void> {
  await StockMove.collection.insertMany([
    {
      sku: "P-1",
      qty: -qty,
      type: "issue",
      created_at: new Date(Date.now() - daysAgo * DAY),
    },
  ]);
}

function create(qty: number, machine = "M1") {
  return createIssueRequest({
    sku: "P-1",
    qty,
    machine,
    via: "app",
    requestedBy: uid(),
  });
}

function vote(id: string, role: VoterRole, approve = true) {
  return decideIssueRequest({ id, role, approve, via: "app", userId: uid() });
}

async function issueMoves() {
  return StockMove.find({ sku: "P-1", type: "issue" });
}

async function setRule(value: unknown): Promise<void> {
  await Setting.create({ _id: "auto_approve", value });
}

describe("pure helpers", () => {
  it("should format ids with four digits when given a sequence", () => {
    expect(formatRequestId(12)).toBe("R-0012");
  });

  it("should treat qty above max(3, ceil(usual*2)) as unusual", () => {
    expect(isUnusual(3, 0)).toBe(false);
    expect(isUnusual(4, 0)).toBe(true);
    expect(isUnusual(20, 10)).toBe(false);
    expect(isUnusual(21, 10)).toBe(true);
  });

  it("should refuse auto-approve when Vital, unusual, unpriced or off", () => {
    const base = {
      rule: { on: true, limit: 150 },
      unusual: false,
      price: 10,
      qty: 1,
      criticality: "Essential",
    };
    expect(shouldAutoApprove(base)).toBe(true);
    expect(shouldAutoApprove({ ...base, criticality: "Vital" })).toBe(false);
    expect(shouldAutoApprove({ ...base, unusual: true })).toBe(false);
    expect(shouldAutoApprove({ ...base, price: undefined })).toBe(false);
    expect(
      shouldAutoApprove({ ...base, rule: { on: false, limit: 150 } }),
    ).toBe(false);
  });
});

describe("createIssueRequest", () => {
  it("should reject when qty exceeds on-hand minus other pending requests", async () => {
    await seedPart({ stock: 5 });
    await create(3);
    await expect(create(3)).rejects.toMatchObject({
      code: "NOT_ENOUGH_STOCK",
      status: 409,
      message: "Only 2 × Bearing available",
    });
  });

  it("should throw NOT_FOUND when the part does not exist", async () => {
    await expect(create(1)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("should auto-approve a priced Essential part with one issue move", async () => {
    await seedPart({ price: 10, stock: 10 });
    const res = await create(2);
    expect(res).toMatchObject({
      id: "R-0001",
      status: "approved",
      stock: 10,
      unusual: false,
    });
    expect(res.message).toBe("2 × Bearing approved. Collect from the store.");
    const moves = await issueMoves();
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ qty: -2, ref: "R-0001 · M1" });
    const doc = await IssueRequest.findById("R-0001");
    expect(doc?.auto_reason).toBe("Normal quantity, value 20 under limit 150");
  });

  it("should auto-approve at the limit and hold requests a paisa over", async () => {
    await seedPart({ price: 50, stock: 10 });
    await setRule({ on: true, limit: 150 });
    expect((await create(3)).status).toBe("approved");
    await Part.updateOne({ _id: "P-1" }, { price: 50.01 });
    expect((await create(3)).status).toBe("pending");
  });

  it("should auto-approve when float rounding would break 1.1 x 3 vs 3.3", async () => {
    await seedPart({ price: 1.1, stock: 10 });
    await setRule({ on: true, limit: 3.3 });
    expect((await create(3)).status).toBe("approved");
  });

  it("should keep Vital parts pending regardless of value", async () => {
    await seedPart({ price: 1, criticality: "Vital", stock: 10 });
    const res = await create(1);
    expect(res.status).toBe("pending");
    expect(res.message).toBe(`Request ${res.id} sent for approval.`);
    expect(await issueMoves()).toHaveLength(0);
  });

  it("should flag qty 4 as unusual with no history and keep it pending", async () => {
    await seedPart({ price: 1, stock: 20 });
    expect((await create(3)).unusual).toBe(false);
    const res = await create(4);
    expect(res).toMatchObject({ unusual: true, status: "pending" });
  });

  it("should use 13 weeks of history for the unusual threshold", async () => {
    await seedPart({ stock: 500 });
    await seedIssues(130, 30);
    const usual = await create(20);
    expect(usual).toMatchObject({ unusual: false, usualWeek: 10 });
    expect((await create(21)).unusual).toBe(true);
  });

  it("should ignore issues older than 91 days", async () => {
    await seedPart({ price: 1, stock: 500 });
    await seedIssues(130, 100);
    expect((await create(4)).unusual).toBe(true);
  });

  it("should stay pending when no price or the rule is off", async () => {
    await seedPart({ stock: 10 });
    expect((await create(1)).status).toBe("pending");
    await Part.updateOne({ _id: "P-1" }, { price: 1 });
    await setRule({ on: false, limit: 150 });
    expect((await create(1)).status).toBe("pending");
  });

  it("should treat a malformed setting as off and a missing one as on with 150", async () => {
    await seedPart({ price: 1, stock: 10 });
    expect((await create(1)).status).toBe("approved");
    await setRule({ on: "yes" });
    expect((await create(1)).status).toBe("pending");
  });

  it("should treat an auto_approve setting with a null value as off", async () => {
    await seedPart({ price: 1, stock: 10 });
    await setRule(null);
    expect((await create(1)).status).toBe("pending");
  });

  it("should number requests sequentially", async () => {
    await seedPart({ stock: 10 });
    expect((await create(1)).id).toBe("R-0001");
    expect((await create(1)).id).toBe("R-0002");
  });

  it("should let exactly one of two concurrent creates succeed", async () => {
    await seedPart({ stock: 5 });
    const results = await Promise.allSettled([create(3), create(3)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  });
});

describe("decideIssueRequest", () => {
  it("should issue the stock with one move when a manager approves", async () => {
    await seedPart({ stock: 10 });
    const { id } = await create(4);
    expect(await vote(id, "manager")).toMatchObject({ outcome: "approved", status: "approved" });
    const moves = await issueMoves();
    expect(moves).toHaveLength(1);
    expect(moves[0].qty).toBe(-4);
    expect(await getStockOnHand("P-1")).toBe(6);
  });

  it("should issue the stock just the same when the owner approves", async () => {
    await seedPart({ stock: 10 });
    const { id } = await create(4);
    expect(await vote(id, "admin")).toMatchObject({ outcome: "approved", status: "approved" });
    expect(await getStockOnHand("P-1")).toBe(6);
  });

  it("should leave zero moves when the request is declined", async () => {
    await seedPart({ stock: 10 });
    const { id } = await create(4);
    const res = await vote(id, "admin", false);
    expect(res).toMatchObject({ outcome: "rejected", status: "rejected", message: `Rejected ${id}.` });
    expect(await issueMoves()).toHaveLength(0);
  });

  it("should be a no-op when someone decides again after it is settled", async () => {
    await seedPart({ stock: 10 });
    const { id } = await create(4);
    await vote(id, "manager");
    for (const role of ["manager", "admin"] as const) {
      expect(await vote(id, role)).toMatchObject({ outcome: "already_decided", message: `${id} is already approved. Nothing changed.` });
    }
    expect(await issueMoves()).toHaveLength(1);
  });

  it("should throw NOT_FOUND for an unknown request", async () => {
    await expect(vote("R-9999", "manager")).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Request R-9999 not found.",
    });
  });

  it("should issue exactly once when a manager and the owner approve at the same moment", async () => {
    await seedPart({ stock: 100 });
    for (let i = 0; i < 5; i += 1) {
      const { id } = await create(4);
      const res = await Promise.all([vote(id, "manager"), vote(id, "admin")]);
      expect(res.map((r) => r.outcome).sort()).toEqual(["already_decided", "approved"]);
      expect((await IssueRequest.findById(id))?.status).toBe("approved");
      expect(await StockMove.countDocuments({ ref: new RegExp(`^${id} `) })).toBe(1);
    }
  });

  it("should issue once when the same role approves twice at the same moment", async () => {
    await seedPart({ stock: 10 });
    const { id } = await create(4);
    const res = await Promise.all([vote(id, "manager"), vote(id, "manager")]);
    expect(res.filter((r) => r.outcome === "approved")).toHaveLength(1);
    expect(await issueMoves()).toHaveLength(1);
  });

  it("should hold the approval back when stock dropped, and allow it again after receiving", async () => {
    await seedPart({ stock: 5 });
    const { id } = await create(4);
    await StockMove.create([{ sku: "P-1", qty: -3, type: "adjust" }]);
    const held = await vote(id, "admin");
    expect(held).toMatchObject({ outcome: "held_back", status: "pending", message: "Only 2 in stock now. Not approved yet." });
    expect((await IssueRequest.findById(id))?.approvals).toHaveLength(0);
    await StockMove.create([{ sku: "P-1", qty: 10, type: "receive" }]);
    expect((await vote(id, "admin")).outcome).toBe("approved");
    expect(await getStockOnHand("P-1")).toBe(8);
  });

  it("should never let on-hand go negative with two concurrent approvals", async () => {
    await seedPart({ stock: 10 });
    const a = await create(4);
    const b = await create(4);
    await StockMove.create([{ sku: "P-1", qty: -3, type: "adjust" }]);
    const res = await Promise.all([vote(a.id, "admin"), vote(b.id, "manager")]);
    expect(res.map((r) => r.outcome).sort()).toEqual(["approved", "held_back"]);
    expect(await getStockOnHand("P-1")).toBe(3);
  });
});
