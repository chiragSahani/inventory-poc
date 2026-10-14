import { describe, expect, it } from "vitest";

import {
  bearer,
  call,
  expectClean,
  roleMatrix,
  seedSupplier,
} from "../test/route-helpers.js";

const ID = "/api/suppliers/" + "a".repeat(24);

describe("role matrix", () => {
  roleMatrix([
    ["post", "/api/suppliers", ["admin"]],
    ["get", "/api/suppliers", ["admin", "manager", "store"]],
    ["get", ID, ["admin", "manager"]],
    ["patch", ID, ["admin"]],
  ]);
});

describe("POST /api/suppliers", () => {
  it("should return 201 with a clean DTO when the owner creates a supplier", async () => {
    const res = await call("post", "/api/suppliers", await bearer("admin"), {
      name: " Acme ",
      waPhone: "+91 98765 43210",
      gstin: "27abcde1234f1z5",
      leadDays: 5,
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: "Acme",
      waPhone: "919876543210",
      gstin: "27ABCDE1234F1Z5",
      leadDays: 5,
    });
    expectClean(res.body);
  });

  it.each([
    ["empty name", { name: " " }],
    ["bad gstin", { name: "A", gstin: "123" }],
    ["bad phone", { name: "A", waPhone: "12" }],
    ["leadDays 400", { name: "A", leadDays: 400 }],
    ["leadDays 1.5", { name: "A", leadDays: 1.5 }],
    ["extra key", { name: "A", price: 1 }],
  ])("should return 400 for %s", async (_n, body) => {
    const res = await call(
      "post",
      "/api/suppliers",
      await bearer("admin"),
      body,
    );
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("should return the GSTIN message when the GSTIN is wrong", async () => {
    const res = await call("post", "/api/suppliers", await bearer("admin"), {
      name: "A",
      gstin: "bad",
    });
    expect(res.body.error.message).toContain("GSTIN should be 15 characters");
  });
});

describe("GET /api/suppliers", () => {
  it("should let store list suppliers sorted by name with meta", async () => {
    await seedSupplier("Zed");
    await seedSupplier("Alpha");
    const res = await call(
      "get",
      "/api/suppliers?limit=1",
      await bearer("store"),
    );
    expect(res.status).toBe(200);
    expect(res.body.data.map((s: { name: string }) => s.name)).toEqual([
      "Alpha",
    ]);
    expect(res.body.meta).toEqual({ page: 1, limit: 1, total: 2 });
    expect(Object.keys(res.body.data[0]).sort()).toEqual(["blacklisted", "id", "name"]);
    expectClean(res.body);
  });

  it("should return one supplier by id", async () => {
    const id = await seedSupplier();
    const res = await call(
      "get",
      `/api/suppliers/${id}`,
      await bearer("manager"),
    );
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(id);
  });

  it("should return 404 for an unknown or non-hex id", async () => {
    const token = await bearer("admin");
    expect((await call("get", ID, token)).status).toBe(404);
    const res = await call("get", "/api/suppliers/nope", token);
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Supplier not found.");
  });
});

describe("PATCH /api/suppliers/:id", () => {
  it("should update the given fields", async () => {
    const id = await seedSupplier();
    const res = await call(
      "patch",
      `/api/suppliers/${id}`,
      await bearer("admin"),
      { leadDays: 3 },
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: "Acme", leadDays: 3 });
  });

  it("should return 400 for an empty body", async () => {
    const id = await seedSupplier();
    const res = await call(
      "patch",
      `/api/suppliers/${id}`,
      await bearer("admin"),
      {},
    );
    expect(res.status).toBe(400);
  });

  it("should return 404 for an unknown supplier", async () => {
    const res = await call("patch", ID, await bearer("admin"), { name: "X" });
    expect(res.status).toBe(404);
  });
});
