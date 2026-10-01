import { Types } from "mongoose";
import { expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { buildXlsx } from "../test/sheet-fixtures.js";
import { commitImport, previewImport } from "./part-import.service.js";

const userId = new Types.ObjectId().toHexString();
const MAPPING = { headerRow: 1, fields: { name: 0, rack: 1, qty: 2 } };

it("should commit 5000 new rows, then update 5000 rows, in one transaction each", async () => {
  const rows: unknown[][] = [["Name", "Rack", "Qty"]];
  for (let i = 0; i < 5000; i++) rows.push([`Item ${i}`, "A", 1]);
  const buffer = buildXlsx(rows);
  const added = await commitImport({
    buffer,
    kind: "xlsx",
    mapping: MAPPING,
    userId,
  });
  expect(added.counts.add).toBe(5000);
  expect(await Part.countDocuments()).toBe(5000);
  expect(await StockMove.countDocuments()).toBe(5000);
  expect(added.rows[4999].sku).toBe("SP-5000");
  const again = buildXlsx(rows.map((r, i) => (i === 0 ? r : [r[0], "B", 9])));
  const updated = await commitImport({
    buffer: again,
    kind: "xlsx",
    mapping: MAPPING,
    userId,
  });
  expect(updated.counts.update).toBe(5000);
  expect(await Part.countDocuments({ rack: "B" })).toBe(5000);
  expect(await StockMove.countDocuments()).toBe(5000);
}, 120000);

it("should lose leading zeros only when the cell is numeric (known limit)", async () => {
  const buffer = buildXlsx(
    [["Name", "Part No"], ["Washer"]],
    [{ r: 1, c: 1, v: 123, z: "00000" }],
  );
  const res = await previewImport({ buffer, kind: "xlsx" });
  expect(res.rows[0].data.partNo).toBe("123");
});
