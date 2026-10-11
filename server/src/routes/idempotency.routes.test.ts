import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { seedCustomer } from "../test/route-helpers.js";
import type { Role } from "../types/auth.types.js";

const userA = new Types.ObjectId().toHexString();
const userB = new Types.ObjectId().toHexString();
const as = async (role: Role, id: string): Promise<string> => `Bearer ${await signToken(id, role)}`;

let customerId = "";
async function seed(): Promise<void> {
  customerId = await seedCustomer();
  await Part.create({ _id: "SP-1", name: "Pad", criticality: "Vital" });
  await StockMove.create({ sku: "SP-1", qty: 20, type: "receive" });
}
const issue = async (key: string | undefined, id = userA, qty = 2): Promise<request.Response> => {
  const req = request(app).post("/api/issue-requests").set("Authorization", await as("store", id));
  if (key) req.set("Idempotency-Key", key);
  return req.send({ sku: "SP-1", qty, customerId });
};
const receive = async (key: string, qty = 5): Promise<request.Response> =>
  request(app)
    .post("/api/parts/SP-1/moves")
    .set("Authorization", await as("admin", userA))
    .set("Idempotency-Key", key)
    .send({ type: "receive", qty });

describe("Idempotency-Key", () => {
  it("should create one request and replay the same answer when the key is reused", async () => {
    await seed();
    const first = await issue("key-issue-0001");
    const again = await issue("key-issue-0001");
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(await IssueRequest.countDocuments()).toBe(1);
  });

  it("should record a receive once when the same key is sent twice", async () => {
    await seed();
    const first = await receive("key-recv-00001");
    const again = await receive("key-recv-00001");
    expect(again.body.data.id).toBe(first.body.data.id);
    expect(await StockMove.countDocuments({ type: "receive" })).toBe(2);
  });

  it("should treat the same key from another user as a different request", async () => {
    await seed();
    await issue("key-shared-001", userA);
    await issue("key-shared-001", userB);
    expect(await IssueRequest.countDocuments()).toBe(2);
  });

  it("should do the work each time when there is no key", async () => {
    await seed();
    await issue(undefined);
    await issue(undefined);
    expect(await IssueRequest.countDocuments()).toBe(2);
  });

  it("should free the key after a failure so a corrected retry works", async () => {
    await seed();
    const tooMany = await issue("key-retry-0001", userA, 999);
    expect(tooMany.status).toBe(409);
    const fixed = await issue("key-retry-0001", userA, 2);
    expect(fixed.status).toBe(201);
    expect(fixed.headers["idempotent-replayed"]).toBeUndefined();
  });

  it("should refuse a malformed key", async () => {
    await seed();
    const res = await issue("bad key!");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_IDEMPOTENCY_KEY");
  });

  it("should only run one of two simultaneous requests with the same key", async () => {
    await seed();
    const [a, b] = await Promise.all([issue("key-race-00001"), issue("key-race-00001")]);
    // The loser either replays the winner's answer (201) or is told it is in progress (409).
    expect([a.status, b.status]).toContain(201);
    expect([a.status, b.status].every((c) => c === 201 || c === 409)).toBe(true);
    expect(await IssueRequest.countDocuments()).toBe(1);
  });
});
