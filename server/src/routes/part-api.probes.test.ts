import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";

import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { commitImport } from "../services/part-import.service.js";
import { binary, pageCount } from "../test/pdf-helpers.js";
import {
  bearer,
  call,
  expectClean,
  seedSupplier,
  uid,
} from "../test/route-helpers.js";
import { buildXlsx } from "../test/sheet-fixtures.js";

async function reset(): Promise<void> {
  await Promise.all([
    Part.deleteMany({}),
    StockMove.deleteMany({}),
    Counter.deleteMany({}),
  ]);
}

describe("races on POST /api/parts", () => {
  it("should give 5 concurrent auto POSTs 5 distinct contiguous codes (x5)", async () => {
    const token = await bearer("admin");
    for (let round = 0; round < 5; round++) {
      await reset();
      const res = await Promise.all(
        [1, 2, 3, 4, 5].map((n) =>
          call("post", "/api/parts", token, { name: `P${n}`, openingStock: n }),
        ),
      );
      expect(res.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
      const codes = res.map((r) => r.body.data.sku as string).sort();
      expect(codes).toEqual([
        "SP-0001",
        "SP-0002",
        "SP-0003",
        "SP-0004",
        "SP-0005",
      ]);
      expect(await StockMove.countDocuments()).toBe(5);
    }
  });

  it("should never duplicate or orphan when auto races an explicit SP-0003 (x5)", async () => {
    const token = await bearer("admin", uid());
    for (let round = 0; round < 5; round++) {
      await reset();
      await Part.create([
        { _id: "SP-0001", name: "a" },
        { _id: "SP-0002", name: "b" },
      ]);
      const res = await Promise.all([
        call("post", "/api/parts", token, { name: "auto", openingStock: 2 }),
        call("post", "/api/parts", token, {
          name: "explicit",
          sku: "SP-0003",
          openingStock: 3,
        }),
      ]);
      for (const r of res) expect([201, 409]).toContain(r.status);
      const created = res.filter((r) => r.status === 201);
      expect(new Set(created.map((r) => r.body.data.sku)).size).toBe(
        created.length,
      );
      expect(await Part.countDocuments()).toBe(2 + created.length);
      const moves = await StockMove.find().lean();
      expect(moves.length).toBe(created.length);
      for (const m of moves)
        expect(await Part.exists({ _id: m.sku })).toBeTruthy();
      for (const r of res.filter((x) => x.status === 409))
        expect(r.body.error.code).toBe("PART_EXISTS");
    }
  });

  it("should return PDFs and stamp everything for two concurrent unprinted prints (x5)", async () => {
    const token = await bearer("admin");
    for (let round = 0; round < 5; round++) {
      await reset();
      await Part.create(
        Array.from({ length: 6 }, (_, i) => ({
          _id: `SP-${i}`,
          name: `n${i}`,
        })),
      );
      const send = () =>
        call("post", "/api/labels", token, { filter: "unprinted", size: "a4" })
          .buffer(true)
          .parse(binary);
      const [a, b] = await Promise.all([send(), send()]);
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      expect(pageCount(a.body as Buffer)).toBe(1);
      expect(await Part.countDocuments({ printed_at: null })).toBe(0);
    }
  });
});

describe("GET /api/parts probes", () => {
  it("should aggregate exactly once per request, even for an empty page", async () => {
    await Part.create([{ _id: "A", name: "a" }]);
    const token = await bearer("admin");
    for (const url of ["/api/parts", "/api/parts?page=9", "/api/parts?q=zzz"]) {
      const spy = vi.spyOn(Part, "aggregate");
      try {
        const res = await call("get", url, token);
        expect(res.status).toBe(200);
        expect(spy).toHaveBeenCalledTimes(1);
      } finally {
        spy.mockRestore();
      }
    }
  });

  it("should treat regex metacharacters literally", async () => {
    await Part.create([
      { _id: "A", name: "axb" },
      { _id: "B", name: "a.b" },
      { _id: "C", name: "x(y" },
      { _id: "D", name: "k[1]" },
      { _id: "E", name: "back\\slash" },
      { _id: "F", name: "cost$" },
    ]);
    const token = await bearer("admin");
    const names = async (q: string): Promise<string[]> => {
      const res = await call(
        "get",
        `/api/parts?q=${encodeURIComponent(q)}`,
        token,
      );
      expect(res.status).toBe(200);
      return res.body.data.items.map((i: { sku: string }) => i.sku);
    };
    expect(await names(".*")).toEqual([]);
    expect(await names("a.b")).toEqual(["B"]);
    expect(await names("(")).toEqual(["C"]);
    expect(await names("[1]")).toEqual(["D"]);
    expect(await names("\\")).toEqual(["E"]);
    expect(await names("^$")).toEqual([]);
    expect(await names("x$")).toEqual([]);
    expect(await names("$")).toEqual(["F"]);
  });

  it("should validate q length and odd query shapes", async () => {
    await Part.create([{ _id: "A", name: "a" }]);
    const token = await bearer("admin");
    const get = (u: string) => call("get", `/api/parts${u}`, token);
    expect((await get(`?q=${"a".repeat(100)}`)).status).toBe(200);
    expect((await get(`?q=${"a".repeat(101)}`)).status).toBe(400);
    expect((await get("?q[]=a")).status).not.toBe(500);
    expect((await get("?filter[]=low")).status).not.toBe(500);
    expect((await get("?filter=maybe")).status).toBe(400);
    expect((await get("?page=1e20")).status).toBe(400);
    expect((await get("?page=0")).status).toBe(400);
    expect((await get("?page=1.5")).status).toBe(400);
    expect((await get("?limit=0")).status).toBe(400);
    expect((await get("?limit=101")).status).toBe(400);
    expect((await get("?limit=100")).status).toBe(200);
    expect((await get("?limit=abc")).status).toBe(400);
  });

  it("should sort A to Z by default, by code on request, default to 25, and keep shape clean", async () => {
    await Part.create(
      ["SP-0010", "SP-0002", "SP-0001", "b", "A"].map((id) => ({
        _id: id,
        name: id,
      })),
    );
    const token = await bearer("manager");
    const res = await call("get", "/api/parts", token);
    expect(res.body.data.items.map((i: { sku: string }) => i.sku)).toEqual([
      "A",
      "b",
      "SP-0001",
      "SP-0002",
      "SP-0010",
    ]);
    const byCode = await call("get", "/api/parts?sort=code&dir=desc", token);
    expect(byCode.body.data.items.map((i: { sku: string }) => i.sku)).toEqual([
      "SP-0010",
      "SP-0002",
      "SP-0001",
      "b",
      "A",
    ]);
    expect(res.body.data.limit).toBe(25);
    expect(res.body.data.page).toBe(1);
    for (const i of res.body.data.items) {
      expect(i.onHand).toBe(0);
      expect(i).not.toHaveProperty("printedAt");
    }
    expect(res.body.meta).toEqual({ page: 1, limit: 25, total: 5 });
    expectClean(res.body);
  });
});

describe("POST /api/parts probes", () => {
  it.each([-1, 2.5, "5", 1_000_001, 1e21, null, true])(
    "should reject openingStock %j",
    async (openingStock) => {
      const res = await call("post", "/api/parts", await bearer("admin"), {
        name: "x",
        openingStock,
      });
      expect(res.status).toBe(400);
      expect(await Part.countDocuments()).toBe(0);
    },
  );

  it.each(["a/b", "a".repeat(21), "-x", "", ".x", "a b", "é"])(
    "should reject explicit code %j",
    async (sku) => {
      const res = await call("post", "/api/parts", await bearer("admin"), {
        name: "x",
        sku,
      });
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).not.toMatch(/\bSKU\b/);
    },
  );

  it("should accept 20-char and 1_000_000 boundaries and set by_user", async () => {
    const id = uid();
    const res = await call("post", "/api/parts", await bearer("manager", id), {
      name: "x",
      sku: "A".repeat(20),
      openingStock: 1_000_000,
    });
    expect(res.status).toBe(201);
    const moves = await StockMove.find().lean();
    expect(moves).toHaveLength(1);
    expect(String(moves[0].by_user)).toBe(id);
    expect(moves[0].type).toBe("opening");
    expect(res.body.data.onHand).toBe(1_000_000);
  });

  it("should check suppliers", async () => {
    const t = await bearer("admin");
    const unknown = await call("post", "/api/parts", t, {
      name: "x",
      supplierId: new Types.ObjectId().toHexString(),
    });
    expect(unknown.status).toBe(404);
    const bad = await call("post", "/api/parts", t, {
      name: "x",
      supplierId: "nothex",
    });
    expect(bad.status).toBe(400);
    expect(await Part.countDocuments()).toBe(0);
  });

  it("should reject price and unknown keys like onHand and printedAt", async () => {
    const t = await bearer("admin");
    for (const extra of [{ price: 5 }, { onHand: 3 }, { printedAt: "x" }]) {
      const res = await call("post", "/api/parts", t, { name: "x", ...extra });
      expect(res.status).toBe(400);
    }
  });

  it("should reject a whitespace-only name", async () => {
    const res = await call("post", "/api/parts", await bearer("admin"), {
      name: "   ",
    });
    expect(res.status).toBe(400);
  });
});

describe("validation edge cases", () => {
  it("should not return a 500 for GET /api/parts?q=%00", async () => {
    await Part.create({ _id: "A", name: "a" });
    const res = await call("get", "/api/parts?q=%00", await bearer("admin"));
    expect(res.status).toBeLessThan(500);
  });

  it("should reject PATCH price 1e21", async () => {
    await Part.create({ _id: "A", name: "a" });
    const res = await call("patch", "/api/parts/A", await bearer("admin"), {
      price: 1e21,
    });
    expect(res.status).toBe(400);
  });

  it("should reject PATCH price with float noise", async () => {
    await Part.create({ _id: "A", name: "a" });
    const res = await call("patch", "/api/parts/A", await bearer("admin"), {
      price: 0.30000000000000004,
    });
    expect(res.status).toBe(400);
  });
});

describe("PATCH /api/parts/:sku probes", () => {
  const seed = (extra: Record<string, unknown> = {}) =>
    Part.create({ _id: "SP-0001", name: "Seal", rack: "A", ...extra });

  it.each<Record<string, unknown>>([
    { name: { $gt: "" } },
    { rack: { $set: 1 } },
    { supplierId: { $ne: null } },
    { price: { $gt: 0 } },
    { leadDays: { $inc: 1 } },
    { __proto__: { name: "x" }, constructor: 1 },
    {},
    { sku: "X" },
    { sku: null },
    { onHand: 5 },
    { printedAt: "2020-01-01" },
    { nope: 1 },
    { name: null },
    { tracking: null },
    { rack: "" },
    { price: 0 },
    { price: 1.234 },
    { price: -1 },
    { price: "5" },
    { price: null },
  ])("should reject %j", async (body) => {
    await seed();
    const res = await call(
      "patch",
      "/api/parts/SP-0001",
      await bearer("admin"),
      JSON.parse(JSON.stringify(body)) as object,
    );
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/\bSKU\b/);
    const after = await Part.findById("SP-0001").lean();
    expect(after?.name).toBe("Seal");
    expect(after?.rack).toBe("A");
  });

  it.each([1.15, 4.35, 8.2, 19.99, 0.07, 1.1, 0.01, 99999999.99])(
    "should accept price %d and store it exactly",
    async (price) => {
      await seed();
      const res = await call(
        "patch",
        "/api/parts/SP-0001",
        await bearer("manager"),
        { price },
      );
      expect(res.status).toBe(200);
      expect(res.body.data.price).toBe(price);
      expect(res.body.data.priceSource).toBe("Entered");
    },
  );

  it("should not touch price_at for the same price and set it for a change", async () => {
    await seed();
    const t = await bearer("admin");
    await call("patch", "/api/parts/SP-0001", t, { price: 10.1 });
    const first = (await Part.findById("SP-0001").lean())?.price_at;
    expect(first).toBeInstanceOf(Date);
    await new Promise((r) => setTimeout(r, 15));
    await call("patch", "/api/parts/SP-0001", t, { price: 10.1 });
    expect((await Part.findById("SP-0001").lean())?.price_at).toEqual(first);
    await call("patch", "/api/parts/SP-0001", t, { price: 10.11 });
    const third = (await Part.findById("SP-0001").lean())?.price_at as Date;
    expect(third.getTime()).toBeGreaterThan((first as Date).getTime());
  });

  it("should leave an Invoice-sourced price untouched when the same price is sent", async () => {
    await seed({ price: "7.50", price_source: "Invoice" });
    const res = await call(
      "patch",
      "/api/parts/SP-0001",
      await bearer("admin"),
      { price: 7.5, name: "Seal 2" },
    );
    expect(res.status).toBe(200);
    expect(res.body.data.priceSource).toBe("Invoice");
  });

  it("should set, clear and validate supplier, and null optional text", async () => {
    await seed({ part_no: "PN", category: "c", machine: "m" });
    const t = await bearer("admin");
    const sid = await seedSupplier();
    const set = await call("patch", "/api/parts/SP-0001", t, {
      supplierId: sid,
    });
    expect(set.status).toBe(200);
    expect(set.body.data.supplierId).toBe(sid);
    const clear = await call("patch", "/api/parts/SP-0001", t, {
      supplierId: null,
    });
    expect(clear.body.data).not.toHaveProperty("supplierId");
    const unknown = await call("patch", "/api/parts/SP-0001", t, {
      supplierId: new Types.ObjectId().toHexString(),
    });
    expect(unknown.status).toBe(404);
    const nulls = await call("patch", "/api/parts/SP-0001", t, {
      partNo: null,
      category: null,
      machine: null,
      rack: null,
    });
    expect(nulls.status).toBe(200);
    for (const k of ["partNo", "category", "machine", "rack"])
      expect(nulls.body.data).not.toHaveProperty(k);
    expectClean(nulls.body);
  });

  it("should 404 an unknown part and leave no side effects", async () => {
    const res = await call("patch", "/api/parts/NOPE", await bearer("admin"), {
      name: "x",
      price: 5,
    });
    expect(res.status).toBe(404);
    expect(await Part.countDocuments()).toBe(0);
  });

  it("should let the import treat an Entered price as existing", async () => {
    await seed({ part_no: "PN-1" });
    await call("patch", "/api/parts/SP-0001", await bearer("admin"), {
      price: 12,
    });
    await commitImport({
      buffer: buildXlsx([
        ["Name", "Part No", "Qty", "Price"],
        ["Seal", "PN-1", 1, 99],
      ]),
      kind: "xlsx",
      mapping: {
        headerRow: 1,
        fields: { name: 0, partNo: 1, qty: 2, price: 3 },
      },
      userId: uid(),
    });
    const doc = await Part.findById("SP-0001").lean();
    expect(Number(doc?.price?.toString())).toBe(12);
    expect(doc?.price_source).toBe("Entered");
  });
});

describe("supplier role on parts reads", () => {
  it("should return 403 for the list, a part and the QR routes", async () => {
    await Part.create({ _id: "A", name: "a" });
    const t = await bearer("supplier");
    for (const u of [
      "/api/parts",
      "/api/parts/A",
      "/api/parts/A/qr.svg",
      "/api/parts/A/qr.png",
      "/api/parts/A/label.pdf",
    ])
      expect((await call("get", u, t)).status).toBe(403);
  });
});
