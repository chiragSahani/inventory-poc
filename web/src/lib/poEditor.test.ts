import { beforeEach, describe, expect, it } from "vitest";
import { startSession } from "./auth";
import { emptyPo, hasErrors, newLine, poBody, validatePo } from "./poEditor";

describe("validatePo", () => {
  it("should ask for a vendor and a part on an empty order", () => {
    const e = validatePo(emptyPo());
    expect(e.supplierId).toBe("Pick the vendor.");
    expect(Object.values(e.line)[0]?.sku).toBe("Pick a part.");
  });

  it("should flag a part that is on the order twice, and a bad quantity or rate", () => {
    const a = { ...newLine("P-1"), qty: "0" };
    const b = { ...newLine("P-1"), rate: "12.345" };
    const e = validatePo({ ...emptyPo("v1"), lines: [a, b] });
    expect(e.line[a.key]?.qty).toBe("Enter how many.");
    expect(e.line[b.key]?.sku).toBe("This part is already on the order.");
    expect(e.line[b.key]?.rate).toMatch(/Use a number/);
  });

  it("should pass a complete order", () => {
    expect(hasErrors(validatePo({ ...emptyPo("v1"), lines: [{ ...newLine("P-1"), rate: "10" }] }))).toBe(false);
  });
});

describe("poBody", () => {
  beforeEach(() => {
    startSession({ accessToken: "t", user: { id: "u1", name: "Asha", role: "admin" } });
  });

  it("should send numbers as numbers and leave out an empty rate or GST", () => {
    const body = poBody({ supplierId: "v1", expectedOn: "2026-12-01", notes: " Gate 2 ", lines: [{ ...newLine("P-1"), qty: "4", rate: "250", gstRate: "18" }, { ...newLine("P-2"), qty: "2" }] });
    expect(body).toEqual({
      supplierId: "v1",
      expectedOn: "2026-12-01",
      notes: "Gate 2",
      lines: [{ sku: "P-1", qty: 4, rate: 250, gstRate: 18 }, { sku: "P-2", qty: 2 }],
    });
  });

  it("should leave out the rate and GST when a manager saves an order", () => {
    startSession({ accessToken: "t", user: { id: "u1", name: "Asha", role: "manager" } });
    const body = poBody({ supplierId: "v1", expectedOn: "", notes: "", lines: [{ ...newLine("P-1"), qty: "4", rate: "250", gstRate: "18" }] });
    expect(body.lines).toEqual([{ sku: "P-1", qty: 4 }]);
  });
});
