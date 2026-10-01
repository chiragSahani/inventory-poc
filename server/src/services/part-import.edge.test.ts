import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { buildCsv, buildXlsx } from "../test/sheet-fixtures.js";
import type { ImportMapping } from "../types/part-import.types.js";
import { commitImport, previewImport } from "./part-import.service.js";

const userId = new Types.ObjectId().toHexString();

async function snapshot(): Promise<unknown> {
  return {
    parts: await Part.find().sort({ _id: 1 }).lean(),
    moves: await StockMove.find().sort({ _id: 1 }).lean(),
    counters: await Counter.find().sort({ _id: 1 }).lean(),
  };
}

const preview = (aoa: unknown[][], mapping?: ImportMapping) =>
  previewImport({ buffer: buildXlsx(aoa), kind: "xlsx", mapping });

const commit = (aoa: unknown[][], mapping: ImportMapping) =>
  commitImport({ buffer: buildXlsx(aoa), kind: "xlsx", mapping, userId });

describe("header detection", () => {
  it.each([[3], [10]])("should find the header on row %i", async (n) => {
    const aoa: unknown[][] = Array.from({ length: n - 1 }, () => ["Title"]);
    aoa.push(["Sr", "Name", "Qty"], [1, "Seal", 2]);
    const res = await preview(aoa);
    expect(res.headerRow).toBe(n);
    expect(res.rows[0].row).toBe(n + 1);
    expect(res.rows[0].action).toBe("add");
  });

  it("should fail with HEADER_NOT_FOUND when name is only on row 11", async () => {
    const aoa: unknown[][] = Array.from({ length: 10 }, () => ["Title"]);
    aoa.push(["Name"], ["Seal"]);
    await expect(preview(aoa)).rejects.toMatchObject({
      code: "HEADER_NOT_FOUND",
    });
  });
});

describe("part numbers and keys", () => {
  it("should keep numeric and zero-padded part numbers as strings", async () => {
    const rows = [
      ["Name", "Part No"],
      ["Bearing", 6205],
      ["Washer", "00123"],
    ];
    for (const buffer of [buildXlsx(rows), buildCsv(rows)]) {
      const kind = buffer[0] === 0x50 ? ("xlsx" as const) : ("csv" as const);
      const res = await previewImport({ buffer, kind });
      expect(res.rows[0].data.partNo).toBe("6205");
      expect(res.rows[1].data.partNo).toBe("00123");
    }
  });

  it("should treat name + empty partNo and name + partNo as different keys", async () => {
    await Part.create({ _id: "P-1", name: "Seal" });
    const res = await preview([
      ["Name", "Part No"],
      ["Seal", null],
      ["Seal", "S-1"],
      ["seal", "s-1"],
    ]);
    expect(res.rows.map((r) => r.action)).toEqual(["update", "add", "skip"]);
    expect(res.rows[2].warnings).toContain("Repeats row 3.");
  });

  it("should handle Unicode names", async () => {
    const res = await commit(
      [["Name"], ["Ölfilter Ünit"], ["油封"], ["Résistance"]],
      { headerRow: 1, fields: { name: 0 } },
    );
    expect(res.counts.add).toBe(3);
    const names = (await Part.find().lean()).map((p) => p.name).sort();
    expect(names).toContain("油封");
    const again = await preview([["Name"], ["ÖLFILTER ÜNIT"], ["油封"]]);
    expect(again.rows.map((r) => r.action)).toEqual(["update", "update"]);
  });

  it("should flag a name that is only punctuation as an error", async () => {
    const res = await preview([["Name"], ["---"], ["   "], ["ok"]]);
    expect(res.rows[0].action).toBe("error");
  });
});

describe("cell rules", () => {
  it("should apply qty rules", async () => {
    const res = await preview([
      ["Name", "Qty"],
      ["a", 0],
      ["b", null],
      ["c", 2.5],
      ["d", -1],
      ["e", 1e3],
      ["f", "1,250"],
      ["g", "1e3"],
      ["h", "abc"],
      ["i", 1000001],
    ]);
    const act = res.rows.map((r) => `${r.row}:${r.action}`);
    expect(act).toEqual([
      "2:add",
      "3:add",
      "4:error",
      "5:error",
      "6:add",
      "7:add",
      "8:error",
      "9:error",
      "10:error",
    ]);
    expect(res.rows[4].data.qty).toBe(1000);
    expect(res.rows[5].data.qty).toBe(1250);
  });

  it("should apply price rules", async () => {
    const res = await preview([
      ["Name", "Price"],
      ["a", "₹ 45.50"],
      ["b", "Rs.12"],
      ["c", 0],
      ["d", 10.256],
      ["e", -3],
      ["f", "free"],
    ]);
    expect(res.rows[0].data.price).toBe(45.5);
    expect(res.rows[1].data.price).toBe(12);
    expect(res.rows[2].warnings).toContain("Price 0 ignored.");
    expect(res.rows[2].action).toBe("add");
    expect(res.rows[3].warnings).toContain("Price rounded to 10.26.");
    expect(res.rows[4].action).toBe("error");
    expect(res.rows[5].action).toBe("error");
  });

  it("should map criticality by first letter and warn on unknown", async () => {
    const res = await preview([
      ["Name", "Criticality"],
      ["a", "vital"],
      ["b", "V"],
      ["c", "x"],
      ["d", "Desirable"],
    ]);
    expect(res.rows[0].data.criticality).toBe("Vital");
    expect(res.rows[1].data.criticality).toBe("Vital");
    expect(res.rows[2].data.criticality).toBeUndefined();
    expect(res.rows[2].warnings.length).toBe(1);
    expect(res.rows[2].action).toBe("add");
    expect(res.rows[3].data.criticality).toBe("Desirable");
  });

  it("should default tracking to bulk and warn on unknown", async () => {
    const res = await commit(
      [
        ["Name", "Tracking"],
        ["a", null],
        ["b", "serial"],
        ["c", "zzz"],
      ],
      { headerRow: 1, fields: { name: 0, tracking: 1 } },
    );
    expect(res.rows[2].warnings.length).toBe(1);
    const parts = await Part.find().sort({ _id: 1 }).lean();
    expect(parts.map((p) => p.tracking)).toEqual(["bulk", "serial", "bulk"]);
  });
});

describe("preview writes nothing", () => {
  it("should leave parts, moves and counters untouched, even with errors", async () => {
    await Part.create({ _id: "SP-0004", name: "Seal", rack: "A" });
    await StockMove.create({ sku: "SP-0004", qty: 5, type: "opening" });
    await Counter.create({ _id: "part_seq", seq: 4 });
    const before = await snapshot();
    const res = await preview([
      ["Name", "Qty", "Rack", "Price"],
      ["Seal", 9, "B", 5],
      ["New one", 3, null, null],
      ["Bad", "abc", null, null],
      [null, 1, null, null],
    ]);
    expect(res.counts.error).toBe(2);
    expect(res.counts.add).toBe(1);
    expect(await snapshot()).toEqual(before);
  });
});

describe("commit semantics", () => {
  const MAP = { headerRow: 1, fields: { name: 0, partNo: 1, qty: 2, rack: 3 } };

  it("should never change stock, name or part_no on update, nor clear on blank", async () => {
    await Part.create({
      _id: "P-1",
      name: "Seal",
      part_no: "S-1",
      rack: "A1",
      category: "Seals",
    });
    await StockMove.create({ sku: "P-1", qty: 5, type: "opening" });
    const res = await commit(
      [
        ["Name", "Part No", "Qty", "Rack"],
        ["SEAL", "s-1", 99, null],
      ],
      MAP,
    );
    expect(res.rows[0].action).toBe("update");
    const part = await Part.findById("P-1").lean();
    expect(part?.name).toBe("Seal");
    expect(part?.part_no).toBe("S-1");
    expect(part?.rack).toBe("A1");
    expect(part?.category).toBe("Seals");
    expect(await StockMove.countDocuments()).toBe(1);
    expect(res.rows[0].warnings.join(" ")).toContain("Stock is 5");
  });

  it("should block the commit when an error row is present", async () => {
    const before = await snapshot();
    await expect(
      commit(
        [
          ["Name", "Part No", "Qty", "Rack"],
          ["Good", null, 1, null],
          ["Bad", null, -1, null],
        ],
        MAP,
      ),
    ).rejects.toMatchObject({ code: "IMPORT_HAS_ERRORS", status: 400 });
    expect(await snapshot()).toEqual(before);
  });

  it("should honour a mapping that differs from the detected one", async () => {
    const aoa = [
      ["Name", "Description", "Qty"],
      ["Seal", "Big seal", 4],
    ];
    const detected = await preview(aoa);
    expect(detected.rows[0].data.name).toBe("Seal");
    await commit(aoa, { headerRow: 1, fields: { name: 1, qty: 2 } });
    const part = await Part.findOne().lean();
    expect(part?.name).toBe("Big seal");
  });

  it("should not create an opening move for qty 0 or blank", async () => {
    await commit(
      [
        ["Name", "Qty"],
        ["a", 0],
        ["b", null],
        ["c", 2],
      ],
      { headerRow: 1, fields: { name: 0, qty: 1 } },
    );
    expect(await StockMove.countDocuments()).toBe(1);
  });

  it("should store the price as Import source for new parts and update rows without price", async () => {
    await Part.create({ _id: "P-1", name: "Old" });
    await Part.create({ _id: "P-2", name: "Priced", price: "9.00" });
    await commit(
      [
        ["Name", "Price"],
        ["New", 12.5],
        ["Old", 7],
        ["Priced", 99],
      ],
      { headerRow: 1, fields: { name: 0, price: 1 } },
    );
    const p1 = await Part.findById("P-1").lean();
    const p2 = await Part.findById("P-2").lean();
    const fresh = await Part.findOne({ name: "New" }).lean();
    expect(p1?.price?.toString()).toBe("7.00");
    expect(p1?.price_source).toBe("Import");
    expect(p2?.price?.toString()).toBe("9.00");
    expect(p2?.price_source).toBeUndefined();
    expect(fresh?.price?.toString()).toBe("12.50");
    expect(fresh?.price_source).toBe("Import");
    expect(fresh?.price_at).toBeInstanceOf(Date);
  });
});
