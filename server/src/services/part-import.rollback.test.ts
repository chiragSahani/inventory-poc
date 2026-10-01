import { Types } from "mongoose";
import { expect, it } from "vitest";

import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { buildXlsx } from "../test/sheet-fixtures.js";
import { commitImport } from "./part-import.service.js";

const MAPPING = {
  headerRow: 1,
  fields: { name: 0, partNo: 1, rack: 2, qty: 3 },
};
const buffer = buildXlsx([
  ["Name", "Part No", "Rack", "Qty"],
  ["Seal", null, "B2", 1],
  ["Pin", "DUP-1", null, 2],
  ["Gear", "DUP-1", null, 3],
]);
const input = {
  buffer,
  kind: "xlsx" as const,
  mapping: MAPPING,
  userId: new Types.ObjectId().toHexString(),
};

it("should roll back everything when a duplicate key hits inside the transaction", async () => {
  await Part.create({ _id: "P-1", name: "Seal", rack: "A1" });
  await Part.collection.createIndex(
    { part_no: 1 },
    {
      unique: true,
      name: "test_fail",
      partialFilterExpression: { part_no: { $type: "string" } },
    },
  );
  try {
    await expect(commitImport(input)).rejects.toMatchObject({
      code: "IMPORT_CONFLICT",
      status: 409,
    });
    expect(await Part.countDocuments()).toBe(1);
    expect(await StockMove.countDocuments()).toBe(0);
    expect((await Part.findById("P-1"))?.rack).toBe("A1");
    expect(await Counter.findById("part_seq")).toBeNull();
  } finally {
    await Part.collection.dropIndex("test_fail");
  }
  const result = await commitImport(input);
  expect(result.rows.map((r) => r.sku)).toEqual(["P-1", "SP-0001", "SP-0002"]);
});
