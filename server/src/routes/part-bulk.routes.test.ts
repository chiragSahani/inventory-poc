import { describe, expect, it } from "vitest";

import { IdempotencyKey } from "../models/IdempotencyKey.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { bearer, call, roleMatrix, uid } from "../test/route-helpers.js";
import request from "supertest";
import { app } from "../app.js";

// Columns: A name, B code, C part number, D category, E rack, F quantity, G reorder at, H size, I price
const mapping = { fields: { name: 0, code: 1, partNo: 2, category: 3, rack: 4, qty: 5, minStock: 6, tracking: 7, price: 8 } };
// A row with no price cell of its own costs 450.
const sheet = (...cells: (string | number | null)[][]): { row: number; cells: (string | number | null)[] }[] =>
  cells.map((c, i) => ({ row: i + 2, cells: c.length > 8 ? c : [...c, ...Array<null>(8 - c.length).fill(null), 450] }));
const validate = async (rows: ReturnType<typeof sheet>, role: "admin" | "manager" = "admin") =>
  call("post", "/api/parts/import/validate", await bearer(role), { rows, mapping });
const commit = async (rows: ReturnType<typeof sheet>, onExisting: "update" | "skip" = "update", key?: string, id = uid()) => {
  const req = request(app)
    .post("/api/parts/import")
    .set("Authorization", await bearer("admin", id))
    .send({ rows, mapping, onExisting });
  return key ? req.set("Idempotency-Key", key) : req;
};
const onHand = async (sku: string): Promise<number> =>
  (await StockMove.aggregate([{ $match: { sku } }, { $group: { _id: null, t: { $sum: "$qty" } } }]))[0]?.t ?? 0;

describe("import roles", () => {
  roleMatrix([
    ["post", "/api/parts/import/validate", ["admin"]],
    ["post", "/api/parts/import", ["admin"]],
  ]);
});

describe("POST /api/parts/import/validate", () => {
  it("should count ready, existing and problem rows and write nothing", async () => {
    await Part.create({ _id: "SP-0001", name: "Seal", part_no: "S-1" });
    const res = await validate(
      sheet(["Pin", null, "P-1", null, null, 3, null], ["Seal", null, "S-1", null, null, 9, null], [null, null, null, null, null, 1, null]),
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      ready: 1,
      existing: 1,
      problems: [{ row: 4, field: "name", message: "Part name is missing.", fix: "Add a name in column A." }],
    });
    expect(await Part.countDocuments()).toBe(1);
    expect(await StockMove.countDocuments()).toBe(0);
  });

  it("should reject a bad mapping, too many rows and odd cells with 400", async () => {
    const token = await bearer("admin");
    const post = (body: object) => call("post", "/api/parts/import/validate", token, body);
    expect((await post({ rows: sheet(["a"]), mapping: { fields: { name: 0 } } })).status).toBe(400);
    expect((await post({ rows: sheet(["a", 1]), mapping: { fields: { name: 0, qty: 0 } } })).status).toBe(400);
    expect((await post({ rows: [], mapping })).status).toBe(400);
    expect((await post({ rows: [{ row: 2, cells: [{ $gt: "" }] }], mapping })).status).toBe(400);
    expect((await post({ rows: new Array(5001).fill({ row: 2, cells: ["a"] }), mapping })).status).toBe(400);
  });

  it("should accept a sheet of 5,000 rows in one request", async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => ({ row: i + 2, cells: [`Part ${i}`, null, null, "Seals", "R1", 1, 2, null, 450] }));
    const res = await call("post", "/api/parts/import/validate", await bearer("admin"), { rows, mapping });
    expect(res.status).toBe(200);
    expect(res.body.data.ready).toBe(5000);
  });
});

describe("part size (small = one label for the box, big = a label on each piece)", () => {
  it("should save Small as bulk and Big as serial, default to bulk, and flag anything else", async () => {
    const res = await commit(
      sheet(
        ["Bolt M8", null, null, null, null, 500, null, "Small"],
        ["Gearbox", null, null, null, null, 2, null, "big"],
        ["Washer", null, null, null, null, 9, null, null],
      ),
    );
    const [bolt, gearbox, washer] = res.body.data.newPartIds as string[];
    expect((await Part.findById(bolt))?.tracking).toBe("bulk");
    expect((await Part.findById(gearbox))?.tracking).toBe("serial");
    expect((await Part.findById(washer))?.tracking).toBe("bulk");
    const bad = await validate(sheet(["Pin", null, null, null, null, 1, null, "medium"]));
    expect(bad.body.data.problems[0]).toMatchObject({ field: "tracking", message: 'Part size "medium" is not Small or Big.' });
  });

  it("should update the size of an existing part", async () => {
    await Part.create({ _id: "SP-0001", name: "Gearbox" });
    await commit(sheet(["Gearbox", "SP-0001", null, null, null, 0, null, "Big"]), "update");
    expect((await Part.findById("SP-0001"))?.tracking).toBe("serial");
  });
});

describe("POST /api/parts/import", () => {
  it("should add new parts with codes, details and an opening move", async () => {
    const res = await commit(sheet(["Pin", null, "P-1", "Pins", "R2", 5, 2], ["Seal", "ACC-7", null, null, null, 0, null]));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ added: 2, updated: 0, skipped: 0 });
    const [generated, asked] = res.body.data.newPartIds as string[];
    expect(generated).toMatch(/^SP-\d{4}$/);
    expect(asked).toBe("ACC-7");
    expect(await Part.findById(generated).lean()).toMatchObject({ name: "Pin", part_no: "P-1", category: "Pins", rack: "R2", min_stock: 2 });
    expect(await onHand(generated)).toBe(5);
    expect(await StockMove.countDocuments({ sku: "ACC-7" })).toBe(0);
    expect((await StockMove.findOne({ sku: generated }))?.type).toBe("opening");
  });

  it("should update an existing part and adjust stock by the difference, never editing the ledger", async () => {
    await Part.create({ _id: "SP-0001", name: "Seal", part_no: "S-1", rack: "R1" });
    await StockMove.create({ sku: "SP-0001", qty: 10, type: "opening" });
    const res = await commit(sheet(["Seal ring", null, "S-1", "Seals", "R9", 4, 3]), "update");
    expect(res.body.data).toMatchObject({ added: 0, updated: 1, skipped: 0 });
    expect(await Part.findById("SP-0001").lean()).toMatchObject({ name: "Seal ring", category: "Seals", rack: "R9", min_stock: 3 });
    const moves = await StockMove.find({ sku: "SP-0001" }).sort({ _id: 1 });
    expect(moves.map((m) => [m.type, m.qty])).toEqual([["opening", 10], ["adjust", -6]]);
    expect(await onHand("SP-0001")).toBe(4);
  });

  it("should write no move when the quantity already matches", async () => {
    await Part.create({ _id: "SP-0001", name: "Seal" });
    await StockMove.create({ sku: "SP-0001", qty: 4, type: "opening" });
    await commit(sheet(["Seal", "SP-0001", null, null, null, 4, null]), "update");
    expect(await StockMove.countDocuments({ sku: "SP-0001" })).toBe(1);
  });

  it("should leave an existing part alone when told to skip", async () => {
    await Part.create({ _id: "SP-0001", name: "Seal", rack: "R1" });
    const res = await commit(sheet(["Seal", "SP-0001", null, null, "R9", 50, null], ["Pin", null, null, null, null, 1, null]), "skip");
    expect(res.body.data).toMatchObject({ added: 1, updated: 0, skipped: 1 });
    expect((await Part.findById("SP-0001"))?.rack).toBe("R1");
    expect(await onHand("SP-0001")).toBe(0);
  });

  it("should leave out rows with problems and count them as skipped", async () => {
    const res = await commit(sheet(["Pin", null, null, null, null, 1, null], ["Bad", null, null, null, null, "ten", null]));
    expect(res.body.data).toMatchObject({ added: 1, skipped: 1 });
    expect(await Part.countDocuments()).toBe(1);
  });

  it("should treat a code that already exists as an existing part, not a new one", async () => {
    await Part.create({ _id: "ACC-1", name: "Taken" });
    const res = await commit(sheet(["Pin", null, null, null, null, 1, null], ["Seal", "ACC-1", null, null, null, 1, null]), "skip");
    expect(res.body.data).toMatchObject({ added: 1, skipped: 1 });
    expect(await Part.countDocuments()).toBe(2);
  });

  it("should add a code once when two imports race for it", async () => {
    const rows = sheet(["Seal", "ACC-5", null, null, null, 1, null]);
    const results = await Promise.all([commit(rows, "skip"), commit(rows, "skip")]);
    expect(results.map((r) => r.status).every((s) => s === 200 || s === 409)).toBe(true);
    expect(await Part.countDocuments({ _id: "ACC-5" })).toBe(1);
    expect(await StockMove.countDocuments({ sku: "ACC-5" })).toBe(1);
  });

  it("should replay the first answer for the same Idempotency-Key and do nothing twice", async () => {
    const rows = sheet(["Pin", null, null, null, null, 5, null]);
    const id = uid();
    const first = await commit(rows, "update", "import-key-0001", id);
    const again = await commit(rows, "update", "import-key-0001", id);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(again.body.data).toEqual(first.body.data);
    expect(await Part.countDocuments()).toBe(1);
    expect(await StockMove.countDocuments()).toBe(1);
    expect(await IdempotencyKey.countDocuments()).toBe(1);
  });

  it("should require onExisting", async () => {
    const res = await call("post", "/api/parts/import", await bearer("admin"), { rows: sheet(["a", 1]), mapping });
    expect(res.status).toBe(400);
  });

  it("should treat formulas and regex characters as plain text", async () => {
    const res = await commit(sheet(["=SUM(A1)", null, ".*", null, null, 1, null]));
    expect(res.body.data.added).toBe(1);
    expect((await Part.findById(res.body.data.newPartIds[0]))?.name).toBe("=SUM(A1)");
  });
});

describe("price column", () => {
  const send = async (rows: ReturnType<typeof sheet>, role: "admin" | "manager" = "admin") =>
    request(app).post("/api/parts/import").set("Authorization", await bearer(role)).send({ rows, mapping, onExisting: "update" });

  it("should save the price on a new part as an imported price", async () => {
    const res = await send(sheet(["Bearing", "TST-1", null, null, null, 4, 2, null, "₹1,250.50"]));
    expect(res.body.data.added).toBe(1);
    const part = await Part.findById("TST-1").lean();
    expect(part?.price?.toString()).toBe("1250.50");
    expect(part?.price_source).toBe("Import");
  });

  it("should fill a missing price on an existing part but never overwrite one already set", async () => {
    await Part.create({ _id: "TST-1", name: "Bearing" });
    await Part.create({ _id: "TST-2", name: "Seal", price: "90.00", price_source: "Invoice" });
    await send(sheet(["Bearing", "TST-1", null, null, null, 0, null, null, 300], ["Seal", "TST-2", null, null, null, 0, null, null, 999]));
    expect((await Part.findById("TST-1").lean())?.price?.toString()).toBe("300.00");
    const kept = await Part.findById("TST-2").lean();
    expect(kept?.price?.toString()).toBe("90.00");
    expect(kept?.price_source).toBe("Invoice");
  });

  it("should flag a price that is not an amount", async () => {
    const res = await call("post", "/api/parts/import/validate", await bearer("admin"), { rows: sheet(["Pin", null, null, null, null, 1, null, null, "about 50"]), mapping });
    expect(res.body.data.problems).toEqual([expect.objectContaining({ field: "price" })]);
  });

  it("should leave out a new part with no price, and say why when checking", async () => {
    const res = await send(sheet(["Pin", "TST-1", null, null, null, 1, null, null, null]));
    expect(res.body.data).toMatchObject({ added: 0, skipped: 1 });
    expect(await Part.findById("TST-1").lean()).toBeNull();
    const checked = await validate(sheet(["Pin", null, null, null, null, 1, null, null, null]));
    expect(checked.body.data.problems).toEqual([{ row: 2, field: "price", message: "Pin has no price.", fix: "Write what one piece cost, like 450." }]);
  });

  it("should not let a manager import", async () => {
    expect((await send(sheet(["Bearing", "TST-1", null, null, null, 4, null, null, 500]), "manager")).status).toBe(403);
  });
});
