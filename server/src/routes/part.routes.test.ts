import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import {
  bearer,
  call,
  expectClean,
  roleMatrix,
  seedSupplier,
} from "../test/route-helpers.js";

describe("POST /api/parts", () => {
  it("should return 201 when the owner creates a part with a price", async () => {
    const token = await signToken("u1", "admin");
    const res = await request(app)
      .post("/api/parts")
      .set("Authorization", `Bearer ${token}`)
      .send({ sku: "P-admin", name: "Bearing", price: 100 });

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({
      sku: "P-admin",
      name: "Bearing",
      tracking: "bulk",
      supplierIds: [],
      price: 100,
      priceSource: "Entered",
      onHand: 0,
    });
  });

  it("should return 403 when a manager tries to create a part", async () => {
    const token = await signToken("u1", "manager");
    const res = await request(app)
      .post("/api/parts")
      .set("Authorization", `Bearer ${token}`)
      .send({ sku: "P-1", name: "Bearing", price: 100 });
    expect(res.status).toBe(403);
  });

  it("should return 400 with Enter the price when the owner leaves the price out", async () => {
    const token = await signToken("u1", "admin");
    const res = await request(app)
      .post("/api/parts")
      .set("Authorization", `Bearer ${token}`)
      .send({ sku: "P-1", name: "Bearing" });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.error)).toContain("Enter the price.");
  });

  it("should return 401 without a token", async () => {
    const res = await request(app)
      .post("/api/parts")
      .send({ sku: "P-1", name: "Bearing" });
    expect(res.status).toBe(401);
  });

  it("should return 401 for a token signed with another secret", async () => {
    const { SignJWT } = await import("jose");
    const badToken = await new SignJWT({ role: "admin" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u1")
      .setExpirationTime("8h")
      .sign(new TextEncoder().encode("some-other-secret"));

    const res = await request(app)
      .post("/api/parts")
      .set("Authorization", `Bearer ${badToken}`)
      .send({ sku: "P-1", name: "Bearing" });
    expect(res.status).toBe(401);
  });

  it("should return 403 when a mechanic tries to create a part", async () => {
    const token = await signToken("u1", "mechanic");
    const res = await request(app)
      .post("/api/parts")
      .set("Authorization", `Bearer ${token}`)
      .send({ sku: "P-1", name: "Bearing" });
    expect(res.status).toBe(403);
  });

  it("should return 409 when the part code already exists", async () => {
    const token = await signToken("u1", "admin");
    await Part.create({ _id: "P-1", name: "Bearing" });
    const res = await request(app)
      .post("/api/parts")
      .set("Authorization", `Bearer ${token}`)
      .send({ sku: "P-1", name: "Bearing 2", price: 100 });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PART_EXISTS");
  });

  it("should return 400 when name is missing", async () => {
    const token = await signToken("u1", "admin");
    const res = await request(app)
      .post("/api/parts")
      .set("Authorization", `Bearer ${token}`)
      .send({ sku: "P-1" });
    expect(res.status).toBe(400);
  });

  it("should return 400 when the part code has a slash", async () => {
    const token = await signToken("u1", "admin");
    const res = await request(app)
      .post("/api/parts")
      .set("Authorization", `Bearer ${token}`)
      .send({ sku: "a/b", name: "Bearing" });
    expect(res.status).toBe(400);
  });

  it("should keep a price sent on create as an entered price", async () => {
    const token = await signToken("u1", "admin");
    const res = await request(app)
      .post("/api/parts")
      .set("Authorization", `Bearer ${token}`)
      .send({ sku: "P-1", name: "Bearing", price: 100 });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ price: 100, priceSource: "Entered" });
  });
});

describe("GET /api/parts/:sku", () => {
  it("should return onHand matching the seeded moves", async () => {
    const token = await signToken("u1", "mechanic");
    await Part.create({ _id: "P-1", name: "Bearing" });
    await StockMove.create([
      { sku: "P-1", qty: 10, type: "receive" },
      { sku: "P-1", qty: -4, type: "issue" },
    ]);

    const res = await request(app)
      .get("/api/parts/P-1")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.onHand).toBe(6);
  });

  it("should return 404 for an unknown part code", async () => {
    const token = await signToken("u1", "mechanic");
    const res = await request(app)
      .get("/api/parts/UNKNOWN")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(404);
  });
});

describe("GET /api/parts", () => {
  it("should paginate results", async () => {
    const token = await signToken("u1", "mechanic");
    await Part.create([
      { _id: "P-1", name: "Bearing" },
      { _id: "P-2", name: "Belt" },
    ]);

    const res = await request(app)
      .get("/api/parts?limit=1")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.meta.total).toBe(2);
  });
});

describe("part supplier", () => {
  roleMatrix([
    ["patch", "/api/parts/P-1", ["admin", "manager"]],
    ["get", "/api/parts", ["admin", "manager", "store", "mechanic"]],
    ["get", "/api/parts/P-1", ["admin", "manager", "store", "mechanic"]],
  ]);

  it("should create a part with a supplierId", async () => {
    const sid = await seedSupplier();
    const res = await call("post", "/api/parts", await bearer("admin"), {
      sku: "P-1",
      name: "Bearing",
      price: 100,
      supplierId: sid,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.supplierId).toBe(sid);
    expectClean(res.body);
  });

  it("should return 404 for an unknown supplier and 400 for a non-hex one on create", async () => {
    const token = await bearer("admin");
    const unknown = await call("post", "/api/parts", token, {
      sku: "P-1",
      name: "B",
      price: 100,
      supplierId: "a".repeat(24),
    });
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.message).toBe("Supplier not found.");
    const bad = await call("post", "/api/parts", token, {
      sku: "P-1",
      name: "B",
      supplierId: "xyz",
    });
    expect(bad.status).toBe(400);
  });

  it("should make the owner add a price when saving a part that has none, but not a manager", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const owner = await bearer("admin");
    const blocked = await call("patch", "/api/parts/P-1", owner, { rack: "R1" });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error.message).toBe("Enter the price.");
    expect((await call("patch", "/api/parts/P-1", await bearer("manager"), { rack: "R1" })).status).toBe(200);
    const priced = await call("patch", "/api/parts/P-1", owner, { rack: "R2", price: 120 });
    expect(priced.status).toBe(200);
    expect(priced.body.data).toMatchObject({ rack: "R2", price: 120 });
    expect((await call("patch", "/api/parts/P-1", owner, { rack: "R3" })).status).toBe(200);
  });

  it("should set and clear the supplier on PATCH", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const sid = await seedSupplier();
    const token = await bearer("manager");
    const set = await call("patch", "/api/parts/P-1", token, {
      supplierId: sid,
    });
    expect(set.body.data.supplierId).toBe(sid);
    const cleared = await call("patch", "/api/parts/P-1", token, {
      supplierId: null,
    });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.supplierId).toBeUndefined();
  });

  it("should return 404 for an unknown part or supplier on PATCH", async () => {
    const token = await bearer("admin");
    const sid = await seedSupplier();
    const noPart = await call("patch", "/api/parts/NOPE", token, {
      supplierId: sid,
    });
    expect(noPart.status).toBe(404);
    await Part.create({ _id: "P-1", name: "Bearing" });
    const noSup = await call("patch", "/api/parts/P-1", token, {
      supplierId: "b".repeat(24),
    });
    expect(noSup.status).toBe(404);
  });

  it.each([
    ["non-hex", { supplierId: "xyz" }],
    ["zero price", { price: 0 }],
    ["empty", {}],
  ])("should return 400 on PATCH for %s", async (_n, body) => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const res = await call(
      "patch",
      "/api/parts/P-1",
      await bearer("admin"),
      body,
    );
    expect(res.status).toBe(400);
  });

  it("should return 400 when a stock move carries unitCost", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const res = await call(
      "post",
      "/api/parts/P-1/moves",
      await bearer("admin"),
      {
        type: "receive",
        qty: 1,
        unitCost: 5,
      },
    );
    expect(res.status).toBe(400);
  });
});
