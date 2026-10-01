import { describe, expect, it } from "vitest";

import { clockSerial, serialOf } from "../../test/sheet-fixtures.js";
import { AppError } from "../../util/app-error.js";
import {
  parseRegisterDate,
  parseRegisterLayout,
  parseRegisterRows,
  toUtc,
} from "./register.js";

describe("parseRegisterDate", () => {
  it.each([
    ["16.06.26", { y: 2026, m: 6, d: 16 }],
    ["1.2.2027", { y: 2027, m: 2, d: 1 }],
    [clockSerial(16, 6, 26), { y: 2026, m: 6, d: 16 }],
    [clockSerial(31, 7, 26), { y: 2026, m: 7, d: 31 }],
    [serialOf(2026, 8, 5), { y: 2026, m: 8, d: 5 }],
  ])("should read %s", (input, expected) => {
    expect(parseRegisterDate(input)).toEqual(expected);
  });

  it.each(["31.02.26", 0, 0.0, 500, "abc", null, 2, 80000])(
    "should return null for %s",
    (input) => {
      expect(parseRegisterDate(input)).toBeNull();
    },
  );

  it("should build UTC dates", () => {
    expect(toUtc({ y: 2026, m: 6, d: 16 }, 12).toISOString()).toBe(
      "2026-06-16T12:00:00.000Z",
    );
  });
});

const HEAD = [
  "Sr.No",
  "Parts Name",
  "Parts Number",
  "Quantity",
  "16.06.26",
  clockSerial(20, 6, 26),
  "Final",
];

describe("register layout and rows", () => {
  it("should parse layout and rows with moves and errors", () => {
    const rows = [
      HEAD,
      [1, "Bearing", "B1", 10, -3, "-", 7],
      [1, "Dup", null, 1, null, null, 1],
      [2, "Belt", null, 5, 2, null, 9],
      [null, null, null, null, null, null, null],
      [3, "", null, "x", "y", null, null],
    ];
    const layout = parseRegisterLayout(rows);
    expect(layout.dateCols.map((c) => c.letter)).toEqual(["E", "F"]);
    const parsed = parseRegisterRows(rows, layout);
    expect(parsed).toHaveLength(4);
    expect(parsed[0]).toMatchObject({
      sku: "SP-0001",
      partNo: "B1",
      opening: 10,
      computed: 7,
      finalValue: 7,
    });
    expect(parsed[0].moves).toHaveLength(1);
    expect(parsed[1].errors).toEqual(["Sr.No 1 is repeated."]);
    expect(parsed[2].computed).toBe(7);
    expect(parsed[3].errors).toHaveLength(3);
  });

  it("should throw naming the column when a date title is unreadable", () => {
    const rows = [["Sr.No", "Name", "Qty", "bad", "Final"]];
    expect(() => parseRegisterLayout(rows)).toThrow(AppError);
    expect(() => parseRegisterLayout(rows)).toThrow(/Column D/);
  });

  it("should throw when the Final column is missing", () => {
    expect(() => parseRegisterLayout([["Sr.No", "Name", "Qty"]])).toThrow(
      /Final/,
    );
  });
});
