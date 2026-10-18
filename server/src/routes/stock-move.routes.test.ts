import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { Part } from "../models/Part.js";
import type { Role } from "../types/auth.types.js";

const uid = (): string => new Types.ObjectId().toHexString();

async function as(role: Role): Promise<string> {
  return `Bearer ${await signToken(uid(), role)}`;
}

describe("POST /api/parts/:sku/moves", () => {
  it("should return 403 when a manager adds stock directly, since only the owner can", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const res = await request(app).post("/api/parts/P-1/moves").set("Authorization", await as("manager")).send({ type: "receive", qty: 5 });
    expect(res.status).toBe(403);
  });

  it.each(["admin"] as const)(
    "should return 201 with onHand when a %s records a receive",
    async (role) => {
      await Part.create({ _id: "P-1", name: "Bearing" });
      const res = await request(app)
        .post("/api/parts/P-1/moves")
        .set("Authorization", await as(role))
        .send({ type: "receive", qty: 5, ref: "PO-1" });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        sku: "P-1",
        qty: 5,
        type: "receive",
        ref: "PO-1",
        onHand: 5,
      });
      expect(res.body.data).not.toHaveProperty("_id");
      expect(res.body.data).not.toHaveProperty("__v");
    },
  );

  it.each(["mechanic", "supplier"] as const)(
    "should return 403 when a %s records a move",
    async (role) => {
      const res = await request(app)
        .post("/api/parts/P-1/moves")
        .set("Authorization", await as(role))
        .send({ type: "receive", qty: 5 });
      expect(res.status).toBe(403);
    },
  );

  it("should return 401 without a token", async () => {
    const res = await request(app)
      .post("/api/parts/P-1/moves")
      .send({ type: "receive", qty: 5 });
    expect(res.status).toBe(401);
  });

  it.each([
    ["issue type", { type: "issue", qty: 1 }],
    ["negative receive", { type: "receive", qty: -1 }],
    ["zero return", { type: "return", qty: 0 }],
    ["fractional qty", { type: "receive", qty: 2.5 }],
    ["zero adjust", { type: "adjust", qty: 0 }],
    ["unitCost", { type: "receive", qty: 1, unitCost: 5 }],
    ["extra key", { type: "receive", qty: 1, foo: 1 }],
  ])("should return 400 when the body has %s", async (_n, body) => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const res = await request(app)
      .post("/api/parts/P-1/moves")
      .set("Authorization", await as("admin"))
      .send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("should accept a negative adjust", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const token = await as("admin");
    await request(app)
      .post("/api/parts/P-1/moves")
      .set("Authorization", token)
      .send({ type: "receive", qty: 5 });
    const res = await request(app)
      .post("/api/parts/P-1/moves")
      .set("Authorization", token)
      .send({ type: "adjust", qty: -2 });
    expect(res.status).toBe(201);
    expect(res.body.data.onHand).toBe(3);
  });

  it("should return 404 when the part does not exist", async () => {
    const res = await request(app)
      .post("/api/parts/NOPE/moves")
      .set("Authorization", await as("admin"))
      .send({ type: "receive", qty: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});

describe("the store and stock in", () => {
  it("should not let the store add stock directly: it scans a receipt for approval instead", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const res = await request(app).post("/api/parts/P-1/moves").set("Authorization", await as("store")).send({ type: "receive", qty: 5 });
    expect(res.status).toBe(403);
  });
});

describe("GET /api/parts/:sku/moves", () => {
  it("should list newest first with pagination meta", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const token = await as("admin");
    for (const qty of [1, 2, 3]) {
      await request(app)
        .post("/api/parts/P-1/moves")
        .set("Authorization", token)
        .send({ type: "receive", qty });
    }
    const res = await request(app)
      .get("/api/parts/P-1/moves?page=1&limit=2")
      .set("Authorization", token);
    expect(res.status).toBe(200);
    expect(res.body.data.map((m: { qty: number }) => m.qty)).toEqual([3, 2]);
    expect(res.body.meta).toEqual({ page: 1, limit: 2, total: 3 });
    expect(res.body.data[0]).not.toHaveProperty("_id");

    const page2 = await request(app)
      .get("/api/parts/P-1/moves?page=2&limit=2")
      .set("Authorization", token);
    expect(page2.body.data.map((m: { qty: number }) => m.qty)).toEqual([1]);
  });

  it("should return 403 for a mechanic", async () => {
    const res = await request(app)
      .get("/api/parts/P-1/moves")
      .set("Authorization", await as("mechanic"));
    expect(res.status).toBe(403);
  });

  it("should return 404 for an unknown part", async () => {
    const res = await request(app)
      .get("/api/parts/NOPE/moves")
      .set("Authorization", await as("admin"));
    expect(res.status).toBe(404);
  });
});
