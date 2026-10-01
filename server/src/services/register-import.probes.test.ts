import { spawnSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { buildXlsx, clockSerial, serialOf } from "../test/sheet-fixtures.js";
import { importRegister } from "./register-import.service.js";

const DUR = clockSerial(31, 7, 26);
const CLOCK = clockSerial(16, 7, 26);
const DATE = serialOf(2026, 8, 5);

function register(
  header: unknown[],
  rows: unknown[][],
  numericCols: number[] = [],
): Buffer {
  const cells = numericCols.map((c) => ({
    r: 0,
    c,
    v: header[c] as number,
  }));
  return buildXlsx([header, ...rows], cells);
}

const HEADER = [
  "Sr.No",
  "Parts Name",
  "Parts Number",
  "Quantity",
  "16.06.26",
  CLOCK,
  DUR,
  DATE,
  "Final",
];

describe("register: every header shape in one workbook", () => {
  const rows = [
    [1, "Bearing", "B1", 10, 5, null, "-", -3, 12],
    [2, "Seal", null, 4, null, -1, 2, null, 5],
    [3, "Washer", "W", 20, -2, -2, -2, -2, 12],
  ];

  it("should parse all four date shapes and the moves per column", async () => {
    const report = await importRegister(register(HEADER, rows, [5, 6, 7]), {
      dryRun: false,
    });
    expect(report.dateColumns).toHaveLength(4);
    expect(report.rowErrors).toEqual([]);
    expect(report.mismatches).toEqual([]);
    const moves = await StockMove.find({ sku: "SP-0003" }).sort({
      created_at: 1,
      _id: 1,
    });
    expect(moves.map((m) => m.created_at.toISOString())).toEqual([
      "2026-06-16T00:00:00.000Z",
      "2026-06-16T12:00:00.000Z",
      "2026-07-16T12:00:00.000Z",
      "2026-07-31T12:00:00.000Z",
      "2026-08-05T12:00:00.000Z",
    ]);
    expect(moves.map((m) => m.type)).toEqual([
      "opening",
      "issue",
      "issue",
      "issue",
      "issue",
    ]);
  });

  it("should report a final mismatch yet import the part", async () => {
    const bad = [[1, "Bearing", "B1", 10, 5, null, null, -3, 99]];
    const report = await importRegister(register(HEADER, bad, [5, 6, 7]), {
      dryRun: false,
    });
    expect(report.mismatches).toEqual([
      {
        row: 2,
        sku: "SP-0001",
        name: "Bearing",
        opening: 10,
        moves: 2,
        final: 99,
      },
    ]);
    expect(await Part.countDocuments()).toBe(1);
    expect(await StockMove.countDocuments()).toBe(3);
  });

  it("should warn about wrong date order and date opening from the first date column", async () => {
    const header = [
      "Sr.No",
      "Parts Name",
      "Parts Number",
      "Quantity",
      "05.08.26",
      "16.06.26",
      "Final",
    ];
    const report = await importRegister(
      register(header, [[1, "Pin", null, 5, 1, 1, 7]]),
      { dryRun: false },
    );
    expect(report.warnings.join(" ")).toMatch(/order/i);
    const opening = await StockMove.findOne({ type: "opening" });
    expect(opening?.created_at.toISOString()).toBe("2026-08-05T00:00:00.000Z");
  });

  it("should treat a sparse sheet with blank cells and blank rows safely", async () => {
    const report = await importRegister(
      register(HEADER, [
        [],
        [1, "A", null, null, null, null, null, null, null],
        [null, null, null, null, null, null, null, null, null],
        [2, "B", null, 0, "-", "-", 0, 0, 0],
      ]),
      { dryRun: false },
    );
    expect(report.rowErrors).toEqual([]);
    expect(report.created).toHaveLength(2);
    expect(await StockMove.countDocuments()).toBe(0);
    expect(report.mismatches).toEqual([]);
  });

  it("should create nothing on a second run and never touch the part counter", async () => {
    const file = register(HEADER, rows, [5, 6, 7]);
    await importRegister(file, { dryRun: false });
    const before = [
      await Part.countDocuments(),
      await StockMove.countDocuments(),
    ];
    const second = await importRegister(file, { dryRun: false });
    expect(second.created).toEqual([]);
    expect(second.existing).toHaveLength(3);
    expect(second.movesCreated).toBe(0);
    expect([
      await Part.countDocuments(),
      await StockMove.countDocuments(),
    ]).toEqual(before);
    expect(await Counter.countDocuments()).toBe(0);
  });

  it("should report a conflict for an existing code with a different name and not write its moves", async () => {
    await Part.create({ _id: "SP-0002", name: "Totally different" });
    const report = await importRegister(register(HEADER, rows, [5, 6, 7]), {
      dryRun: false,
    });
    expect(report.conflicts).toHaveLength(1);
    expect(report.conflicts[0].sku).toBe("SP-0002");
    expect(await StockMove.countDocuments({ sku: "SP-0002" })).toBe(0);
    expect(report.created).toHaveLength(2);
  });

  it("should error on duplicate or invalid Sr.No and bad date cells", async () => {
    const report = await importRegister(
      register(HEADER, [
        [1, "A", null, 1, null, null, null, null, 1],
        [1, "B", null, 1, null, null, null, null, 1],
        ["x", "C", null, 1, null, null, null, null, 1],
        [3, "D", null, 1, 2.5, null, null, null, 1],
        [4, "E", null, -1, null, null, null, null, 1],
        [5, "", null, 1, null, null, null, null, 1],
      ]),
      { dryRun: false },
    );
    expect(report.rowErrors.map((e) => e.row)).toEqual([3, 4, 5, 6, 7]);
    expect(await Part.countDocuments()).toBe(1);
  });

  it("should reject an unreadable date title with nothing written", async () => {
    const header = [...HEADER];
    header[4] = "31.02.26";
    await expect(
      importRegister(register(header, rows), { dryRun: false }),
    ).rejects.toThrow();
    expect(await Part.countDocuments()).toBe(0);
  });

  it("should stop at final: columns after it are ignored", async () => {
    const header = [...HEADER, "garbage", "also garbage"];
    const report = await importRegister(
      register(header, [[1, "A", null, 5, 1, null, null, null, 6, 99, 99]]),
      { dryRun: false },
    );
    expect(report.mismatches).toEqual([]);
    expect(await StockMove.countDocuments()).toBe(2);
  });
});

async function runScript(
  buf: Buffer | null,
  extra: string[] = [],
): Promise<{ code: number | null; out: string }> {
  const dir = await mkdtemp(join(tmpdir(), "reg-"));
  const file = join(dir, "reg.xlsx");
  if (buf) await writeFile(file, buf);
  const res = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/import-register.ts", file, ...extra],
    { cwd: process.cwd(), env: process.env, encoding: "utf8", timeout: 60000 },
  );
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

describe("register script exit codes", () => {
  const clean = register(
    HEADER,
    [[1, "Bearing", "B1", 10, 5, null, "-", -3, 12]],
    [5, 6, 7],
  );

  it("should exit 0 when clean and be idempotent", async () => {
    const a = await runScript(clean);
    expect(a.code, a.out).toBe(0);
    expect(await Part.countDocuments()).toBe(1);
    const b = await runScript(clean);
    expect(b.code, b.out).toBe(0);
    expect(await StockMove.countDocuments()).toBe(3);
  });

  it("should exit 2 with the mismatch line", async () => {
    const bad = register(
      HEADER,
      [[12, "Bearing 6205", null, 10, null, null, null, -3, 8]],
      [5, 6, 7],
    );
    const r = await runScript(bad);
    expect(r.code, r.out).toBe(2);
    expect(r.out).toContain(
      "Row 2  SP-0012  Bearing 6205: opening 10 + moves -3 = 7, final says 8",
    );
    expect(await Part.countDocuments()).toBe(1);
  });

  it("should exit 1 and write nothing on a fatal format error", async () => {
    const header = [...HEADER];
    header[4] = "nonsense";
    const r = await runScript(
      register(header, [[1, "A", null, 1, 1, null, null, null, 2]]),
    );
    expect(r.code, r.out).toBe(1);
    expect(await Part.countDocuments()).toBe(0);
  });

  it("should exit 1 for a missing file and write nothing for dry run", async () => {
    expect((await runScript(null)).code).toBe(1);
    const d = await runScript(clean, ["--dry-run"]);
    expect(d.code, d.out).toBe(0);
    expect(await Part.countDocuments()).toBe(0);
  });
});
