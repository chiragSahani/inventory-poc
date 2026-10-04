import { describe, expect, it } from "vitest";
import { autoMatch, columnLetter, missingRequired } from "./partColumns";

describe("autoMatch", () => {
  it("should map Qty, Stock and Quantity to quantity on hand", () => {
    for (const header of ["Qty", "Stock", "Quantity", "Quantity on hand", "On hand"]) {
      expect(autoMatch(["Part name", header]).qty).toBe(1);
    }
  });

  it("should map the usual headers of a stock sheet", () => {
    const m = autoMatch(["Sr No", "Item Name", "Part No.", "Category", "Rack / Bin", "Opening Qty", "Min stock", "Item Code"]);
    expect(m).toEqual({ name: 1, partNo: 2, category: 3, rack: 4, qty: 5, minStock: 6, code: 7, tracking: null, vendors: null });
  });

  it("should not take a part number or code column as the name", () => {
    const m = autoMatch(["Part number", "Code", "Description"]);
    expect(m.name).toBe(2);
    expect(m.partNo).toBe(0);
    expect(m.code).toBe(1);
  });

  it("should use each column once and leave unknown columns unmatched", () => {
    const m = autoMatch(["Name", "Weight", "Notes"]);
    expect(Object.values(m).filter((v) => v !== null)).toEqual([0]);
  });

  it("should match headers with odd case, spacing and punctuation", () => {
    expect(autoMatch(["  PART   NAME ", "QTY."])).toMatchObject({ name: 0, qty: 1 });
    expect(autoMatch(["Reorder at"]).minStock).toBe(0);
  });
});

describe("vendors column", () => {
  it("should match Vendor, Vendors and Supplier headers", () => {
    for (const header of ["Vendor", "Vendors", "Supplier name", "Supplier"]) {
      expect(autoMatch(["Part name", "Qty", header]).vendors).toBe(2);
    }
  });
});

describe("part size column", () => {
  it("should match Part size, Size and Big/Small headers to the part size field", () => {
    for (const header of ["Part size", "Size", "Big / Small", "Tracking"]) {
      expect(autoMatch(["Part name", "Qty", header]).tracking).toBe(2);
    }
  });
});

describe("missingRequired and columnLetter", () => {
  it("should list required fields with no column", () => {
    expect(missingRequired(autoMatch(["Category"])).map((f) => f.key)).toEqual(["name", "qty"]);
    expect(missingRequired(autoMatch(["Name", "Qty"]))).toEqual([]);
  });

  it("should write column letters like Excel", () => {
    expect([0, 1, 25, 26, 27, 701].map(columnLetter)).toEqual(["A", "B", "Z", "AA", "AB", "ZZ"]);
  });
});
