import { describe, expect, it } from "vitest";

import type { ExistingPartKey } from "../../types/part-import.types.js";
import type { BulkRowInput } from "../../types/parts-bulk.types.js";
import { MAX_BULK_ROWS, planBulk } from "./bulk-plan.js";

// Columns: A name, B code, C part number, D quantity, E price (450 unless a row gives its own)
const mapping = { fields: { name: 0, code: 1, partNo: 2, qty: 3, price: 4 } };
const rows = (...cells: (string | number | null)[][]): BulkRowInput[] =>
  cells.map((c, i) => ({
    row: i + 2,
    cells: c.length === 4 ? [...c, 450] : c,
  }));
const existing = (
  sku: string,
  name: string,
  partNo: string | null = null,
  hasPrice = false,
): ExistingPartKey => ({
  sku,
  name,
  partNo,
  hasPrice,
});

describe("planBulk problems", () => {
  it("should say what is wrong and how to fix it when the name is missing", () => {
    const [row] = planBulk(rows([null, null, "P-1", 4]), mapping, []);
    expect(row.action).toBe("error");
    expect(row.problems).toEqual([
      {
        row: 2,
        field: "name",
        message: "Part name is missing.",
        fix: "Add a name in column A.",
      },
    ]);
  });

  it("should flag a quantity that is not a whole number and show what was found", () => {
    const [row] = planBulk(rows(["Seal", null, null, "ten"]), mapping, []);
    expect(row.problems[0]).toMatchObject({
      field: "qty",
      message: 'Quantity must be a whole number. Found "ten".',
    });
    expect(
      planBulk(rows(["Seal", null, null, 2.5]), mapping, [])[0].action,
    ).toBe("error");
    expect(
      planBulk(rows(["Seal", null, null, -1]), mapping, [])[0].action,
    ).toBe("error");
  });

  it("should require a quantity but accept 0", () => {
    const [blank, zero] = planBulk(
      rows(["Seal", null, null, null], ["Pin", null, null, 0]),
      mapping,
      [],
    );
    expect(blank.problems[0].message).toBe("Quantity is missing.");
    expect(zero.action).toBe("add");
  });

  it("should flag a code used twice on the later row and point at the first", () => {
    const planned = planBulk(
      rows(["Seal", "ACC-1", null, 1], ["Pin", "acc-1", null, 1]),
      mapping,
      [],
    );
    expect(planned[0].action).toBe("add");
    expect(planned[1].problems[0]).toEqual({
      row: 3,
      field: "code",
      message: "Code acc-1 is used twice (also row 2).",
      fix: "Change one code or leave it empty.",
    });
  });

  it("should not blame a later row for repeating a row that was itself a problem", () => {
    const planned = planBulk(
      rows(["Seal", "ACC-1", null, "x"], ["Pin", "ACC-1", null, 1]),
      mapping,
      [],
    );
    expect(planned.map((p) => p.action)).toEqual(["error", "add"]);
  });

  it("should flag a part number or name that repeats", () => {
    const planned = planBulk(
      rows(
        ["Seal", null, "P-1", 1],
        ["Seal B", null, "p 1", 1],
        ["Pin", null, null, 1],
        ["PIN", null, null, 1],
      ),
      mapping,
      [],
    );
    expect(planned.map((p) => p.problems[0]?.field)).toEqual([
      undefined,
      "partNo",
      undefined,
      "name",
    ]);
  });

  it("should refuse a code with characters a code cannot have", () => {
    const [row] = planBulk(rows(["Seal", "bad code!", null, 1]), mapping, []);
    expect(row.problems[0].field).toBe("code");
  });

  it("should skip blank rows and stop at 5,000", () => {
    expect(
      planBulk(
        rows([null, null, null, null, null], ["Seal", null, null, 1]),
        mapping,
        [],
      ),
    ).toHaveLength(1);
    const many = Array.from({ length: MAX_BULK_ROWS + 1 }, (_, i) => ({
      row: i + 2,
      cells: [`Part ${i}`, null, null, 1],
    }));
    expect(() => planBulk(many, mapping, [])).toThrow(/5,000/);
  });
});

describe("planBulk departments", () => {
  const withDept = { fields: { ...mapping.fields, department: 5 } };

  it("should take a department from the list, ignoring case", () => {
    const [row] = planBulk(
      [{ row: 2, cells: ["Seal", null, null, 4, 450, "loom"] }],
      withDept,
      [],
    );
    expect(row.action).toBe("add");
    expect(row.data.department).toBe("Loom");
  });

  it("should flag a department that is not on the list and name the six", () => {
    const [row] = planBulk(
      [{ row: 2, cells: ["Seal", null, null, 4, 450, "Sales"] }],
      withDept,
      [],
    );
    expect(row.action).toBe("error");
    expect(row.problems[0]).toMatchObject({
      field: "department",
      message: 'Department "Sales" is not on the list.',
      fix: "Write one of: Loom, Plant, Finishing, Quality, Electric, Printing.",
    });
  });
});

describe("planBulk prices", () => {
  it("should flag a new part with no price, and a price of 0", () => {
    const [blank, zero] = planBulk(
      rows(["Seal", null, null, 1, null], ["Pin", null, null, 1, 0]),
      mapping,
      [],
    );
    expect(blank.problems).toEqual([
      {
        row: 2,
        field: "price",
        message: "Seal has no price.",
        fix: "Write what one piece cost, like 450.",
      },
    ]);
    expect(zero.problems).toEqual([
      expect.objectContaining({
        field: "price",
        message: "Price must be more than 0.",
      }),
    ]);
  });

  it("should let an existing part that has a price leave the cell empty, but not one without", () => {
    const [priced, unpriced] = planBulk(
      rows(
        ["Seal", "SP-0001", null, 1, null],
        ["Pin", "SP-0002", null, 1, null],
      ),
      mapping,
      [existing("SP-0001", "Seal", null, true), existing("SP-0002", "Pin")],
    );
    expect(priced).toMatchObject({ action: "update", problems: [] });
    expect(unpriced.problems[0]).toMatchObject({
      field: "price",
      message: "Pin has no price.",
    });
  });
});

describe("planBulk matching", () => {
  it("should match an existing part on code first, ignoring case", () => {
    const [row] = planBulk(rows(["Anything", "sp-0001", "OTHER", 1]), mapping, [
      existing("SP-0001", "Seal", "S-1"),
      existing("SP-0002", "Pin", "OTHER"),
    ]);
    expect(row).toMatchObject({ action: "update", sku: "SP-0001" });
  });

  it("should fall back to the part number, then to the name for parts with no part number", () => {
    const parts = [
      existing("SP-0001", "Seal", "S-1"),
      existing("SP-0002", "Pin"),
    ];
    const planned = planBulk(
      rows(
        ["New name", null, "s1", 1],
        ["pin", null, null, 1],
        ["Washer", null, null, 1],
      ),
      mapping,
      parts,
    );
    expect(planned.map((p) => [p.action, p.sku])).toEqual([
      ["update", "SP-0001"],
      ["update", "SP-0002"],
      ["add", undefined],
    ]);
  });

  it("should ask for a code when a name matches more than one part", () => {
    const parts = [existing("SP-0001", "Pin"), existing("SP-0002", "Pin")];
    const [row] = planBulk(rows(["Pin", null, null, 1]), mapping, parts);
    expect(row.problems[0]).toMatchObject({
      field: "name",
      fix: "Add the code of the part you mean.",
    });
  });

  it("should give a new part the code asked for", () => {
    expect(
      planBulk(rows(["Seal", "ACC-9", null, 1]), mapping, [])[0],
    ).toMatchObject({ action: "add", sku: "ACC-9" });
  });
});
