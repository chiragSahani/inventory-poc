import { describe, expect, it } from "vitest";

import {
  applyMapping,
  detectColumns,
  fieldsOf,
  findHeaderRow,
} from "./parts-columns.js";

const fieldFor = (header: string): string | null =>
  detectColumns([header])[0].field;

describe("findHeaderRow", () => {
  it("should find the header on row 1", () => {
    expect(findHeaderRow([["Name", "Qty"]])).toBe(1);
  });

  it("should find the header on row 3 under two title rows", () => {
    expect(findHeaderRow([["Store list"], [], ["Sr", "Parts Name"]])).toBe(3);
  });

  it("should return null when no name exists in rows 1-10", () => {
    expect(findHeaderRow([["Qty"], ["Rack"]])).toBeNull();
  });

  it("should ignore a name that only appears on row 11", () => {
    const rows: unknown[][] = Array.from({ length: 10 }, () => ["x"]);
    rows.push(["Name"]);
    expect(findHeaderRow(rows)).toBeNull();
  });
});

describe("detectColumns", () => {
  it.each([
    ["Sr.No", null],
    ["S.No", null],
    ["Serial No", null],
    ["Parts Name", "name"],
    ["Parts Number", "partNo"],
    ["Part No.", "partNo"],
    ["Item No", null],
    ["Item", "name"],
    ["Min Stock", "minStock"],
    ["Opening Qty", "qty"],
    ["Stock Location", "rack"],
    ["Machine Name", "machine"],
    ["Supplier Name", "supplier"],
    ["Used On", "machine"],
    ["Rate", "price"],
    ["Lead time", "leadDays"],
    ["Life (days)", "lifeDays"],
    ["VED", "criticality"],
    ["Tracking", "tracking"],
    ["Category", "category"],
    ["16.06.26", null],
    ["Final", null],
  ])("should map %s to %s", (header, field) => {
    expect(fieldFor(header)).toBe(field);
  });

  it("should give the leftmost of two Qty columns the field and note the other", () => {
    const cols = detectColumns(["Name", "Qty", "Qty"]);
    expect(cols[1].field).toBe("qty");
    expect(cols[2].field).toBeNull();
    expect(cols[2].note).toBe("Also looks like Quantity; ignored.");
  });

  it("should build letters and fields from a mapping", () => {
    const cols = applyMapping(["a", "b", "c"], {
      headerRow: 1,
      fields: { name: 2, qty: 0 },
    });
    expect(cols.map((c) => c.letter)).toEqual(["A", "B", "C"]);
    expect(fieldsOf(cols)).toEqual({ name: 2, qty: 0 });
  });
});
