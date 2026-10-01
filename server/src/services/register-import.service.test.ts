import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { buildXlsx, clockSerial, serialOf } from "../test/sheet-fixtures.js";
import { importRegister } from "./register-import.service.js";

const HEADER = [
  "Sr.No",
  "Parts Name",
  "Parts Number",
  "Quantity",
  "16.06.26",
  clockSerial(16, 7, 26),
  serialOf(2026, 8, 5),
  "Final",
];

function register(rows: unknown[][]): Buffer {
  return buildXlsx(
    [["Register"], HEADER, ...rows],
    [
      { r: 1, c: 5, v: clockSerial(16, 7, 26) },
      { r: 1, c: 6, v: serialOf(2026, 8, 5) },
    ],
  );
}

const GOOD = [
  [1, "Bearing 6205", "B6205", 10, 5, "-", -3, 12],
  [2, "Seal", null, 0, 4, null, null, 4],
];

describe("importRegister", () => {
  it("should create parts and dated moves", async () => {
    const report = await importRegister(register(GOOD), { dryRun: false });
    expect(report.created).toHaveLength(2);
    expect(report.movesCreated).toBe(4);
    const moves = await StockMove.find({ sku: "SP-0001" }).sort({
      created_at: 1,
    });
    expect(moves.map((m) => [m.type, m.qty])).toEqual([
      ["opening", 10],
      ["receive", 5],
      ["issue", -3],
    ]);
    expect(moves[0].created_at.toISOString()).toBe("2026-06-16T00:00:00.000Z");
    expect(moves[1].created_at.toISOString()).toBe("2026-06-16T12:00:00.000Z");
    expect(moves[2].created_at.toISOString()).toBe("2026-08-05T12:00:00.000Z");
    expect(moves.every((m) => m.ref === "Register import" && !m.by_user)).toBe(
      true,
    );
    const part = await Part.findById("SP-0001");
    expect(part?.part_no).toBe("B6205");
    expect(part?.tracking).toBe("bulk");
  });

  it("should pass the final check for good rows", async () => {
    const report = await importRegister(register(GOOD), { dryRun: true });
    expect(report.mismatches).toEqual([]);
    expect(report.rowErrors).toEqual([]);
  });

  it("should report a wrong final and still import the part", async () => {
    const report = await importRegister(
      register([[1, "Bearing", null, 10, 5, null, -3, 8]]),
      { dryRun: false },
    );
    expect(report.mismatches).toEqual([
      {
        row: 3,
        sku: "SP-0001",
        name: "Bearing",
        opening: 10,
        moves: 2,
        final: 8,
      },
    ]);
    expect(await Part.countDocuments()).toBe(1);
  });

  it("should create nothing on a second run", async () => {
    await importRegister(register(GOOD), { dryRun: false });
    const moves = await StockMove.countDocuments();
    const second = await importRegister(register(GOOD), { dryRun: false });
    expect(second.created).toEqual([]);
    expect(second.existing).toHaveLength(2);
    expect(await StockMove.countDocuments()).toBe(moves);
    expect(await Part.countDocuments()).toBe(2);
  });

  it("should report a conflict for an existing code with another name", async () => {
    await Part.create({ _id: "SP-0001", name: "Other thing" });
    const report = await importRegister(register(GOOD), { dryRun: false });
    expect(report.conflicts).toEqual([
      {
        row: 3,
        sku: "SP-0001",
        name: "Bearing 6205",
        existingName: "Other thing",
      },
    ]);
    expect(await StockMove.countDocuments({ sku: "SP-0001" })).toBe(0);
  });

  it("should write nothing on a dry run", async () => {
    const report = await importRegister(register(GOOD), { dryRun: true });
    expect(report.created).toHaveLength(2);
    expect(await Part.countDocuments()).toBe(0);
    expect(await StockMove.countDocuments()).toBe(0);
  });

  it("should throw before any write on an unreadable date title", async () => {
    const bad = buildXlsx([
      ["Sr.No", "Parts Name", "Quantity", "soon", "Final"],
      [1, "Seal", 1, 1, 2],
    ]);
    await expect(importRegister(bad, { dryRun: false })).rejects.toMatchObject({
      code: "REGISTER_FORMAT",
    });
    expect(await Part.countDocuments()).toBe(0);
  });

  it("should report row errors without importing those rows", async () => {
    const report = await importRegister(
      register([
        [1, "Seal", null, "x"],
        [1, "Pin", null, 1],
      ]),
      { dryRun: false },
    );
    expect(report.rowErrors).toHaveLength(2);
    expect(await Part.countDocuments()).toBe(0);
  });
});
