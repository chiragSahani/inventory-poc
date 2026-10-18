import { describe, expect, it } from "vitest";

import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { bearer, call, roleMatrix, uid } from "../test/route-helpers.js";

const NOW = new Date();

// 8 parts: 3 in stock, 2 low (at or under reorder), 2 out, one printed.
async function seed(): Promise<void> {
  await Part.create([
    {
      _id: "SP-0001",
      name: "Ball bearing 6205",
      part_no: "BRG-6205",
      category: "Bearings",
      rack: "R1",
      min_stock: 4,
      printed_at: NOW,
    },
    {
      _id: "SP-0002",
      name: "Brake pad set",
      part_no: "BP-1",
      category: "Brakes",
      rack: "R2",
      min_stock: 4,
    },
    {
      _id: "SP-0003",
      name: "Air filter",
      category: "Filters",
      rack: "R3",
      min_stock: 2,
    },
    { _id: "SP-0004", name: "Belt", category: "Belts", min_stock: 5 },
    { _id: "SP-0005", name: "Clutch plate", category: "Brakes" },
    { _id: "SP-0006", name: "Door seal" },
  ]);
  await StockMove.create([
    { sku: "SP-0001", qty: 20, type: "opening" },
    { sku: "SP-0002", qty: 4, type: "opening" },
    { sku: "SP-0003", qty: 1, type: "opening" },
    { sku: "SP-0004", qty: 9, type: "opening" },
    { sku: "SP-0004", qty: -9, type: "issue" },
    { sku: "SP-0005", qty: 3, type: "opening" },
  ]);
}
const list = async (query = "", role: "admin" | "mechanic" = "admin") => {
  const res = await call("get", `/api/parts${query}`, await bearer(role));
  return {
    res,
    skus: (res.body.data?.items ?? []).map(
      (i: { sku: string }) => i.sku,
    ) as string[],
  };
};

describe("GET /api/parts filters, counts and sorting", () => {
  it("should count every filter for the current search and category", async () => {
    await seed();
    const { res } = await list();
    expect(res.body.data.counts).toEqual({
      all: 6,
      unprinted: 5,
      low: 2,
      out: 2,
    });
    const brakes = await list("?category=Brakes");
    expect(brakes.res.body.data.counts).toEqual({
      all: 2,
      unprinted: 2,
      low: 1,
      out: 0,
    });
    expect(res.body.data.categories).toEqual([
      "Bearings",
      "Belts",
      "Brakes",
      "Filters",
    ]);
  });

  it("should apply the stock rule: 0 is out, at or under the reorder level is low", async () => {
    await seed();
    expect((await list("?filter=out")).skus).toEqual(["SP-0004", "SP-0006"]);
    expect((await list("?filter=low")).skus).toEqual(["SP-0003", "SP-0002"]);
    expect((await list("?filter=unprinted")).skus).not.toContain("SP-0001");
  });

  it("should report totals for the filter, not the whole list", async () => {
    await seed();
    const { res } = await list("?filter=low&limit=1&page=2");
    expect(res.body.data).toMatchObject({ total: 2, page: 2, limit: 1 });
    expect(res.body.data.items).toHaveLength(1);
  });

  it("should search name, code and part number, ignoring case", async () => {
    await seed();
    expect((await list("?q=BRAKE")).skus).toEqual(["SP-0002"]);
    expect((await list("?q=sp-0003")).skus).toEqual(["SP-0003"]);
    expect((await list("?q=brg-")).skus).toEqual(["SP-0001"]);
    expect((await list("?q=.*")).skus).toEqual([]);
  });

  it("should sort by name by default and by each column on request", async () => {
    await seed();
    expect((await list()).skus[0]).toBe("SP-0003");
    expect((await list("?sort=onHand&dir=desc")).skus[0]).toBe("SP-0001");
    expect((await list("?sort=stock")).skus.slice(0, 2).sort()).toEqual([
      "SP-0004",
      "SP-0006",
    ]);
    expect((await list("?sort=label")).skus.at(-1)).toBe("SP-0001");
    expect((await list("?sort=category&dir=desc")).skus[0]).toBe("SP-0003");
    expect((await list("?sort=nope")).res.status).toBe(400);
  });

  it("should return just the codes asked for, and refuse a long list", async () => {
    await seed();
    expect((await list("?ids=SP-0002,SP-0005,NOPE")).skus).toEqual([
      "SP-0002",
      "SP-0005",
    ]);
    const many = Array.from({ length: 101 }, (_, i) => `C${i}`).join(",");
    expect((await list(`?ids=${many}`)).res.status).toBe(400);
  });

  it("should list only the parts of a department, and refuse one not on the list", async () => {
    await seed();
    await Part.updateMany(
      { _id: { $in: ["SP-0002", "SP-0005"] } },
      { department: "Loom" },
    );
    const loom = await list("?department=Loom");
    expect(loom.skus).toEqual(["SP-0002", "SP-0005"]);
    expect(loom.res.body.data.items[0].department).toBe("Loom");
    expect((await list("?department=Sales")).res.status).toBe(400);
  });

  it("should still let a mechanic read", async () => {
    await seed();
    expect((await list("", "mechanic")).res.status).toBe(200);
  });
});

describe("GET /api/parts/next-code", () => {
  roleMatrix([["get", "/api/parts/next-code", ["admin", "manager"]]]);

  it("should preview the next code without using it", async () => {
    await seed();
    const token = await bearer("admin");
    const first = await call("get", "/api/parts/next-code", token);
    expect(first.body.data.code).toBe("SP-0007");
    expect(
      (await call("get", "/api/parts/next-code", token)).body.data.code,
    ).toBe("SP-0007");
    const made = await call("post", "/api/parts", token, {
      price: 100,
      name: "New",
      openingStock: 0,
    });
    expect(made.body.data.sku).toBe("SP-0007");
    expect(
      (await call("get", "/api/parts/next-code", token)).body.data.code,
    ).toBe("SP-0008");
  });
});

describe("DELETE /api/parts/:sku", () => {
  const del = async (
    sku: string,
    role: "admin" | "manager" | "store" = "admin",
  ) =>
    (await import("supertest"))
      .default((await import("../app.js")).app)
      .delete(`/api/parts/${sku}`)
      .set("Authorization", await bearer(role));

  it("should delete a part nothing refers to, for the admin only", async () => {
    await seed();
    expect((await del("SP-0006", "manager")).status).toBe(403);
    expect((await del("SP-0006", "store")).status).toBe(403);
    expect((await del("SP-0006")).status).toBe(200);
    expect(await Part.findById("SP-0006")).toBeNull();
    expect((await del("SP-0006")).status).toBe(404);
  });

  it("should refuse a part with stock history or a request", async () => {
    await seed();
    const moves = await del("SP-0001");
    expect(moves.status).toBe(409);
    expect(moves.body.error.code).toBe("PART_HAS_HISTORY");
    await IssueRequest.create({
      _id: "R-0001",
      sku: "SP-0006",
      qty: 1,
      requested_by: uid(),
      via: "app",
    });
    expect((await del("SP-0006")).status).toBe(409);
    expect(await Part.countDocuments()).toBe(6);
  });
});

describe("POST /api/labels/printed", () => {
  const mark = async (
    body: object,
    role: "admin" | "mechanic" | "store" = "store",
  ) => call("post", "/api/labels/printed", await bearer(role), body);

  it("should set the printed time on the parts named and ignore unknown codes", async () => {
    await seed();
    const res = await mark({ partIds: ["SP-0002", "SP-0003", "NOPE"] });
    expect(res.status).toBe(200);
    expect(res.body.data.marked).toBe(2);
    expect((await Part.findById("SP-0002"))?.printed_at).toBeInstanceOf(Date);
    expect((await Part.findById("SP-0004"))?.printed_at).toBeUndefined();
  });

  it("should refuse mechanics, empty lists and odd bodies", async () => {
    expect((await mark({ partIds: ["SP-0001"] }, "mechanic")).status).toBe(403);
    expect((await mark({ partIds: [] })).status).toBe(400);
    expect((await mark({ partIds: [{ $ne: 1 }] })).status).toBe(400);
    expect((await mark({})).status).toBe(400);
  });
});
