import { describe, expect, it, vi } from "vitest";

import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import {
  bearer,
  call,
  expectClean,
  roleMatrix,
} from "../test/route-helpers.js";

async function seed(docs: { _id: string; name: string; part_no?: string }[]) {
  await Part.create(docs);
}

describe("GET /api/parts search and paging", () => {
  roleMatrix([
    ["get", "/api/parts", ["admin", "manager", "store", "mechanic"]],
  ]);

  it("should search by name, part number and code, case-insensitively", async () => {
    await seed([
      { _id: "SP-0001", name: "Ball Bearing", part_no: "NU-205" },
      { _id: "SP-0002", name: "Belt" },
    ]);
    const token = await bearer("mechanic");
    const byName = await call("get", "/api/parts?q=BEARING", token);
    expect(byName.body.data.items.map((i: { sku: string }) => i.sku)).toEqual([
      "SP-0001",
    ]);
    const byNo = await call("get", "/api/parts?q=nu-2", token);
    expect(byNo.body.data.total).toBe(1);
    const bySku = await call("get", "/api/parts?q=sp-0002", token);
    expect(bySku.body.data.items[0].sku).toBe("SP-0002");
    expectClean(byName.body);
  });

  it("should treat regex characters literally", async () => {
    await seed([
      { _id: "A", name: "axb" },
      { _id: "B", name: "a.b" },
    ]);
    const token = await bearer("admin");
    const dot = await call("get", "/api/parts?q=a.b", token);
    expect(dot.body.data.total).toBe(1);
    for (const q of ["(", "[", "\\"]) {
      const res = await call(
        "get",
        `/api/parts?q=${encodeURIComponent(q)}`,
        token,
      );
      expect(res.status).toBe(200);
    }
  });

  it("should match unicode case-insensitively and ignore whitespace-only q", async () => {
    await seed([
      { _id: "A", name: "Ölfilter" },
      { _id: "B", name: "Belt" },
    ]);
    const token = await bearer("admin");
    const uni = await call(
      "get",
      `/api/parts?q=${encodeURIComponent("öl")}`,
      token,
    );
    expect(uni.body.data.total).toBe(1);
    const blank = await call("get", "/api/parts?q=%20%20", token);
    expect(blank.body.data.total).toBe(2);
  });

  it("should filter by label status and reject other values", async () => {
    await Part.create([
      { _id: "A", name: "A", printed_at: new Date() },
      { _id: "B", name: "B" },
    ]);
    const token = await bearer("admin");
    const all = await call("get", "/api/parts", token);
    const no = await call("get", "/api/parts?filter=unprinted", token);
    expect(
      all.body.data.items.find((i: { sku: string }) => i.sku === "A").printedAt,
    ).toBeTypeOf("string");
    expect(no.body.data.items.map((i: { sku: string }) => i.sku)).toEqual([
      "B",
    ]);
    expect((await call("get", "/api/parts?filter=maybe", token)).status).toBe(
      400,
    );
  });

  it("should default to 25 per page, cap at 100 and reject bad limits", async () => {
    await Part.insertMany(
      Array.from({ length: 26 }, (_, i) => ({
        _id: `P${String(i).padStart(2, "0")}`,
        name: "x",
      })),
    );
    const token = await bearer("admin");
    const res = await call("get", "/api/parts", token);
    expect(res.body.data.items).toHaveLength(25);
    expect(res.body.data).toMatchObject({ total: 26, page: 1, limit: 25 });
    expect(res.body.meta).toEqual({ page: 1, limit: 25, total: 26 });
    expect((await call("get", "/api/parts?limit=101", token)).status).toBe(400);
    expect((await call("get", "/api/parts?limit=0", token)).status).toBe(400);
    const past = await call("get", "/api/parts?page=5", token);
    expect(past.status).toBe(200);
    expect(past.body.data.items).toEqual([]);
    expect(past.body.data.total).toBe(26);
  });

  it("should report onHand with one aggregation", async () => {
    await seed([
      { _id: "A", name: "A" },
      { _id: "B", name: "B" },
    ]);
    await StockMove.create([
      { sku: "A", qty: 10, type: "receive" },
      { sku: "A", qty: -3, type: "issue" },
    ]);
    const spy = vi.spyOn(Part, "aggregate");
    try {
      const res = await call("get", "/api/parts", await bearer("admin"));
      expect(
        res.body.data.items.map((i: { onHand: number }) => i.onHand),
      ).toEqual([7, 0]);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("POST /api/parts codes and opening stock", () => {
  roleMatrix([["post", "/api/parts", ["admin"]]]);

  it("should allocate sequential codes and skip past a manual one", async () => {
    const token = await bearer("admin");
    const a = await call("post", "/api/parts", token, { price: 100, name: "A" });
    const b = await call("post", "/api/parts", token, { price: 100, name: "B" });
    expect([a.body.data.sku, b.body.data.sku]).toEqual(["SP-0001", "SP-0002"]);
    await Part.create({ _id: "SP-0007", name: "M" });
    const c = await call("post", "/api/parts", token, { price: 100, name: "C" });
    expect(c.body.data.sku).toBe("SP-0008");
  });

  it("should leave the counter alone for an explicit code", async () => {
    const res = await call("post", "/api/parts", await bearer("admin"), { price: 100,
      sku: "X-1",
      name: "X",
    });
    expect(res.status).toBe(201);
    expect(await Counter.findById("part_seq")).toBeNull();
  });

  it.each(["a/b", "a".repeat(21), "-x"])(
    "should reject code %s",
    async (sku) => {
      const res = await call("post", "/api/parts", await bearer("admin"), { price: 100,
        sku,
        name: "X",
      });
      expect(res.status).toBe(400);
    },
  );

  it("should reject a bad price and report the duplicate explicit code", async () => {
    const token = await bearer("admin");
    expect(
      (await call("post", "/api/parts", token, { name: "X", price: -5 })).status,
    ).toBe(400);
    await call("post", "/api/parts", token, { price: 100, sku: "D-1", name: "X" });
    const dup = await call("post", "/api/parts", token, { price: 100,
      sku: "D-1",
      name: "Y",
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("PART_EXISTS");
  });

  it("should write exactly one opening move for openingStock", async () => {
    const token = await bearer("admin");
    const res = await call("post", "/api/parts", token, { price: 100,
      name: "X",
      openingStock: 5,
    });
    expect(res.body.data.onHand).toBe(5);
    const moves = await StockMove.find({ sku: res.body.data.sku });
    expect(moves).toHaveLength(1);
    expect(moves[0].type).toBe("opening");
    expect(moves[0].ref).toBe("Opening stock");
    expect(moves[0].by_user).toBeDefined();
    const zero = await call("post", "/api/parts", token, { price: 100, name: "Z" });
    expect(await StockMove.countDocuments({ sku: zero.body.data.sku })).toBe(0);
  });

  it("should roll everything back when the opening move fails", async () => {
    const token = await bearer("admin");
    await StockMove.collection.createIndex(
      { ref: 1 },
      {
        unique: true,
        partialFilterExpression: { ref: "Opening stock" },
        name: "test_fail",
      },
    );
    try {
      await StockMove.create({
        sku: "OLD",
        qty: 1,
        type: "opening",
        ref: "Opening stock",
      });
      const res = await call("post", "/api/parts", token, { price: 100,
        name: "X",
        openingStock: 3,
      });
      expect(res.status).toBe(500);
      expect(await Part.countDocuments()).toBe(0);
      expect(await StockMove.countDocuments()).toBe(1);
      expect(await Counter.findById("part_seq")).toBeNull();
    } finally {
      await StockMove.collection.dropIndex("test_fail");
    }
    const ok = await call("post", "/api/parts", token, { price: 100, name: "X" });
    expect(ok.body.data.sku).toBe("SP-0001");
  });
});

describe("PATCH /api/parts/:sku", () => {
  roleMatrix([["patch", "/api/parts/P-1", ["admin", "manager"]]]);

  it.each([
    [{ sku: "Z" }, "The part code can't be changed."],
    [{ onHand: 5 }, "Stock can't be set here. Record a stock move instead."],
    [{ printedAt: "2020-01-01" }, "This is set when labels are printed."],
    [{}, "Send at least one field to change."],
  ])("should return 400 for %j", async (body, message) => {
    await Part.create({ _id: "P-1", name: "B" });
    const res = await call(
      "patch",
      "/api/parts/P-1",
      await bearer("admin"),
      body,
    );
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain(message);
  });

  it("should reject unknown keys, empty strings and bad prices", async () => {
    await Part.create({ _id: "P-1", name: "B", rack: "A" });
    const token = await bearer("admin");
    for (const body of [
      { nope: 1 },
      { rack: "" },
      { price: 0 },
      { price: 1.234 },
      { price: null },
    ]) {
      expect((await call("patch", "/api/parts/P-1", token, body)).status).toBe(
        400,
      );
    }
  });

  it("should clear a field with null and return onHand", async () => {
    await Part.create({ _id: "P-1", name: "B", rack: "A" });
    await StockMove.create({ sku: "P-1", qty: 4, type: "receive" });
    const res = await call("patch", "/api/parts/P-1", await bearer("manager"), {
      rack: null,
      name: "C",
    });
    expect(res.status).toBe(200);
    expect(res.body.data.rack).toBeUndefined();
    expect(res.body.data).toMatchObject({ name: "C", onHand: 4 });
  });

  it("should stamp the price only when it changes", async () => {
    await Part.create({ _id: "P-1", name: "B" });
    const token = await bearer("admin");
    const first = await call("patch", "/api/parts/P-1", token, { price: 12.5 });
    expect(first.body.data).toMatchObject({
      price: 12.5,
      priceSource: "Entered",
    });
    const at = (await Part.findById("P-1"))?.price_at;
    expect(at).toBeInstanceOf(Date);
    await call("patch", "/api/parts/P-1", token, { price: 12.5, name: "D" });
    expect((await Part.findById("P-1"))?.price_at).toEqual(at);
  });

  it("should return 404 for an unknown part", async () => {
    const res = await call("patch", "/api/parts/NOPE", await bearer("admin"), {
      name: "X",
    });
    expect(res.status).toBe(404);
  });
});
