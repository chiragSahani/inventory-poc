import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { Supplier } from "../models/Supplier.js";
import { buildXlsx } from "../test/sheet-fixtures.js";
import type {
  ImportMapping,
  ImportResultDto,
} from "../types/part-import.types.js";
import { commitImport, previewImport } from "./part-import.service.js";
import { getStockOnHand } from "./stock.service.js";

const HEADER = ["Sr", "Name", "Part No", "Qty", "Rack", "Price", "Supplier"];
const MAPPING: ImportMapping = {
  headerRow: 1,
  fields: {
    name: 1,
    partNo: 2,
    qty: 3,
    rack: 4,
    price: 5,
    supplier: 6,
  },
};
const userId = new Types.ObjectId().toHexString();

const file = (rows: unknown[][]): Buffer => buildXlsx([HEADER, ...rows]);

const commit = (rows: unknown[][]): Promise<ImportResultDto> =>
  commitImport({
    buffer: file(rows),
    kind: "xlsx",
    mapping: MAPPING,
    userId,
  });

const counts = async (): Promise<[number, number, number]> => [
  await Part.countDocuments(),
  await StockMove.countDocuments(),
  await Counter.countDocuments(),
];

describe("previewImport", () => {
  it("should report rows and counts and write nothing", async () => {
    await Part.create({ _id: "P-1", name: "Seal", rack: "A1" });
    const result = await previewImport({
      buffer: file([
        [1, "Seal", null, 3, "B2"],
        [2, "Bearing", "B-1", 10, "C3", 50],
        [3, null, null, 1],
        [4, "Bearing", "B-1", 2],
        [5, "Pin", null, "abc"],
      ]),
      kind: "xlsx",
    });
    expect(result.headerRow).toBe(1);
    expect(result.rows.map((r) => r.action)).toEqual([
      "update",
      "add",
      "error",
      "skip",
      "error",
    ]);
    expect(result.rows[0].sku).toBe("P-1");
    expect(result.rows[0].warnings).toEqual([
      "Stock is 0 in the app; the sheet says 3. Stock was not changed.",
    ]);
    expect(result.rows[3].warnings).toEqual(["Repeats row 3."]);
    expect(result.counts).toEqual({
      rows: 5,
      add: 1,
      update: 1,
      skip: 1,
      error: 2,
      withWarnings: 2,
    });
    expect(result.message).toBe(
      "1 new, 1 to update, 1 skipped, 2 with problems.",
    );
    expect(await counts()).toEqual([1, 0, 0]);
  });
});

describe("commitImport adding", () => {
  it("should add parts with opening moves in sheet order", async () => {
    const result = await commit([
      [1, "Seal", null, 5, "A1", 12.5],
      [2, "Pin", "P-9", 0],
      [3, "Bearing", null, 7],
    ]);
    expect(result.message).toBe("Added 3 parts and updated 0. 0 rows skipped.");
    expect(result.rows.map((r) => r.sku)).toEqual([
      "SP-0001",
      "SP-0002",
      "SP-0003",
    ]);
    const seal = await Part.findById("SP-0001");
    expect(seal?.price?.toString()).toBe("12.50");
    expect(seal?.price_source).toBe("Import");
    expect(seal?.tracking).toBe("bulk");
    const moves = await StockMove.find().sort({ sku: 1 });
    expect(moves.map((m) => [m.sku, m.qty, m.type, m.ref])).toEqual([
      ["SP-0001", 5, "opening", "Parts import"],
      ["SP-0003", 7, "opening", "Parts import"],
    ]);
    expect(moves[0].by_user?.toString()).toBe(userId);
  });

  it("should continue the codes on a second commit", async () => {
    await commit([
      [1, "Seal"],
      [2, "Pin"],
    ]);
    const second = await commit([[1, "Bearing"]]);
    expect(second.rows[0].sku).toBe("SP-0003");
  });

  it("should skip past an existing manual SP code", async () => {
    await Part.create({ _id: "SP-0007", name: "Manual" });
    const result = await commit([[1, "Seal"]]);
    expect(result.rows[0].sku).toBe("SP-0008");
  });

  it("should block the commit when any row has an error", async () => {
    await expect(
      commit([
        [1, "Seal"],
        [2, "Pin", null, "abc"],
      ]),
    ).rejects.toMatchObject({
      code: "IMPORT_HAS_ERRORS",
      status: 400,
    });
    expect(await counts()).toEqual([0, 0, 0]);
  });
});

describe("commitImport updating", () => {
  it("should update details without clearing, touching stock or renaming", async () => {
    await Part.create({
      _id: "P-1",
      name: "Seal",
      part_no: "S-1",
      rack: "A1",
      category: "Seals",
    });
    await StockMove.create([{ sku: "P-1", qty: 4, type: "receive" }]);
    const result = await commit([[1, "SEAL", "s1", 9, "B2"]]);
    expect(result.rows[0].action).toBe("update");
    expect(result.rows[0].warnings).toEqual([
      "Stock is 4 in the app; the sheet says 9. Stock was not changed.",
    ]);
    const part = await Part.findById("P-1");
    expect(part?.rack).toBe("B2");
    expect(part?.category).toBe("Seals");
    expect(part?.name).toBe("Seal");
    expect(part?.part_no).toBe("S-1");
    expect(await StockMove.countDocuments()).toBe(1);
    expect(await getStockOnHand("P-1")).toBe(4);
    const blank = await commit([[1, "Seal", "S-1", null, null]]);
    expect(blank.rows[0].action).toBe("update");
    expect((await Part.findById("P-1"))?.rack).toBe("B2");
  });

  it("should fill a missing price but never overwrite one", async () => {
    await Part.create({ _id: "P-1", name: "Seal" });
    await Part.create({
      _id: "P-2",
      name: "Pin",
      price: "99.00",
      price_source: "Invoice",
    });
    const result = await commit([
      [1, "Seal", null, null, null, 20],
      [2, "Pin", null, null, null, 5],
    ]);
    const seal = await Part.findById("P-1");
    expect(seal?.price?.toString()).toBe("20.00");
    expect(seal?.price_source).toBe("Import");
    const pin = await Part.findById("P-2");
    expect(pin?.price?.toString()).toBe("99.00");
    expect(pin?.price_source).toBe("Invoice");
    expect(result.rows[1].warnings).toContain(
      "Price not changed; this part already has a price.",
    );
  });
});

describe("commitImport suppliers", () => {
  it("should set one match, warn on unknown and duplicates, never create", async () => {
    const acme = await Supplier.create({ name: "Acme" });
    await Supplier.create([{ name: "Twin" }, { name: "twin " }]);
    const result = await commit([
      [1, "A", null, null, null, null, " ACME "],
      [2, "B", null, null, null, null, "Nobody"],
      [3, "C", null, null, null, null, "Twin"],
    ]);
    const parts = await Part.find().sort({ _id: 1 });
    expect(parts[0].supplier_id?.toString()).toBe(acme.id);
    expect(parts[1].supplier_id).toBeUndefined();
    expect(parts[2].supplier_id).toBeUndefined();
    expect(result.rows[1].warnings[0]).toContain("not found");
    expect(result.rows[2].warnings[0]).toContain("More than one supplier");
    expect(await Supplier.countDocuments()).toBe(3);
  });
});
