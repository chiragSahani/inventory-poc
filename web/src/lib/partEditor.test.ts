import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startSession } from "./auth";
import {
  changedBody,
  clearDraft,
  createBody,
  emptyValues,
  isDirty,
  loadDraft,
  saveDraft,
  validate,
  valuesFromPart,
  type PartValues,
} from "./partEditor";

const filled = (over: Partial<PartValues> = {}): PartValues => ({ ...emptyValues, name: "Brake pad", code: "SP-0001", ...over });

afterEach(() => localStorage.clear());

describe("validate", () => {
  it("should ask for the name and the opening quantity on a new part", () => {
    const errors = validate({ ...emptyValues, code: "SP-0001", openingStock: "" }, "add", false);
    expect(errors.name).toBe("Enter the part name.");
    expect(errors.openingStock).toMatch(/opening quantity/);
  });

  it("should not ask for the opening quantity or a code when editing", () => {
    expect(validate(filled({ openingStock: "", code: "" }), "edit", false)).toEqual({});
  });

  it("should reject a bad HSN, a most-to-keep below the reorder level and a taken code", () => {
    const errors = validate(filled({ hsn: "12", minStock: "10", maxStock: "5" }), "add", true);
    expect(errors.hsn).toMatch(/4 to 8 digits/);
    expect(errors.maxStock).toMatch(/below the reorder level/);
    expect(errors.code).toMatch(/used by another part/);
  });

  it("should ask for the new category's name once Add new category is picked", () => {
    expect(validate(filled({ category: "__new__" }), "add", false).newCategory).toMatch(/new category/);
  });
});

describe("request bodies", () => {
  beforeEach(() => {
    startSession({ accessToken: "t", user: { id: "u1", name: "Asha", role: "admin" } });
  });

  it("should not send a price when a manager saves a part", () => {
    startSession({ accessToken: "t", user: { id: "u1", name: "Asha", role: "manager" } });
    expect(createBody(filled({ price: "125.50" }), "SP-0001")).not.toHaveProperty("price");
  });

  it("should send numbers as numbers, leave out blanks and send the code only when it was changed", () => {
    const body = createBody(filled({ minStock: "6", gstRate: "18", price: "125.50", brand: " Bosch ", openingStock: "4" }), "SP-0001");
    expect(body).toMatchObject({ name: "Brake pad", minStock: 6, gstRate: 18, price: 125.5, brand: "Bosch", openingStock: 4, unit: "pcs" });
    expect(body).not.toHaveProperty("sku");
    expect(body).not.toHaveProperty("partNo");
    expect(createBody(filled({ code: "OLD-77" }), "SP-0001").sku).toBe("OLD-77");
  });

  it("should send only the changed fields on edit, and null for one that was emptied", () => {
    const before = valuesFromPart({ sku: "SP-0001", name: "Brake pad", onHand: 3, brand: "Bosch", bin: "B3", minStock: 5 });
    const after = { ...before, brand: "", minStock: "8" };
    expect(changedBody(before, after)).toEqual({ brand: null, minStock: 8 });
  });

  it("should never try to clear a price", () => {
    const before = valuesFromPart({ sku: "SP-0001", name: "x", onHand: 0, price: 10 });
    expect(changedBody(before, { ...before, price: "" })).toEqual({});
  });
});

describe("drafts", () => {
  it("should keep a draft, bring it back and throw it away", () => {
    expect(loadDraft()).toBeNull();
    saveDraft(filled({ brand: "Bosch" }));
    expect(loadDraft()).toMatchObject({ name: "Brake pad", brand: "Bosch" });
    clearDraft();
    expect(loadDraft()).toBeNull();
  });

  it("should tell a changed form from an untouched one", () => {
    expect(isDirty(emptyValues, { ...emptyValues })).toBe(false);
    expect(isDirty(emptyValues, { ...emptyValues, name: "x" })).toBe(true);
  });
});
