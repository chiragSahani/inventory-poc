import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { buildCsv, buildXls, buildXlsx } from "../../test/sheet-fixtures.js";
import { detectKind, readSheet, sniffFile } from "./read-sheet.js";

const AOA = [
  ["Name", "Qty"],
  ["Bearing", 5],
];

describe("sniffFile", () => {
  it("should accept matching content and extension", () => {
    expect(sniffFile(buildXlsx(AOA), "a.XLSX")).toBe("xlsx");
    expect(sniffFile(buildXls(AOA), "a.xls")).toBe("xls");
    expect(sniffFile(buildCsv(AOA), "a.csv")).toBe("csv");
  });

  it.each([
    ["empty", Buffer.alloc(0), "a.csv"],
    ["wrong extension", Buffer.from("MZ"), "a.exe"],
    ["xlsx bytes named csv", buildXlsx(AOA), "a.csv"],
    ["csv bytes named xlsx", buildCsv(AOA), "a.xlsx"],
    ["NUL bytes", Buffer.from([65, 0, 66]), "a.csv"],
    ["invalid utf-8", Buffer.from([0xff, 0xfe, 0x41]), "a.csv"],
    ["no extension", buildCsv(AOA), "data"],
  ])("should reject %s", (_label, buf, name) => {
    expect(() => sniffFile(buf, name)).toThrow(
      expect.objectContaining({ code: "UNSUPPORTED_FILE" }),
    );
  });

  it("should detect kinds from bytes", () => {
    expect(detectKind(buildXlsx(AOA))).toBe("xlsx");
    expect(detectKind(Buffer.alloc(0))).toBeNull();
  });
});

describe("readSheet", () => {
  it.each([
    ["xlsx", buildXlsx(AOA)],
    ["xls", buildXls(AOA)],
    ["csv", buildCsv(AOA)],
  ] as const)("should read a %s file", (kind, buf) => {
    const qty = kind === "csv" ? "5" : 5;
    expect(readSheet(buf, kind).rows).toEqual([
      ["Name", "Qty"],
      ["Bearing", qty],
    ]);
  });

  it("should fail with FILE_UNREADABLE for a zip that is not an xlsx", () => {
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6]);
    expect(() => readSheet(zip, "xlsx")).toThrow(
      expect.objectContaining({ code: "FILE_UNREADABLE" }),
    );
  });

  it("should read a formula cell as its saved value", () => {
    const buf = buildXlsx(
      [["Name", "Qty"], ["Bearing"]],
      [{ r: 1, c: 1, v: 42, f: "A1+1" }],
    );
    expect(readSheet(buf, "xlsx").rows[1]).toEqual(["Bearing", 42]);
  });

  it("should cap columns at 50 with a warning", () => {
    const row = Array.from({ length: 60 }, (_v, i) => `c${i}`);
    const grid = readSheet(buildXlsx([row]), "xlsx");
    expect(grid.rows[0]).toHaveLength(50);
    expect(grid.warnings).toHaveLength(1);
  });

  it("should not pollute prototypes from a __proto__ header", () => {
    const grid = readSheet(
      buildCsv([
        ["__proto__", "Name"],
        ["x", "y"],
      ]),
      "csv",
    );
    expect(grid.rows[0][0]).toBe("__proto__");
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it("should keep blank rows so array index maps to sheet row", () => {
    const grid = readSheet(buildXlsx([["Name"], [], ["A"]]), "xlsx");
    expect(grid.rows[2]).toEqual(["A"]);
  });

  it("should expose the worksheet through the xlsx package", () => {
    expect(typeof XLSX.read).toBe("function");
  });
});
