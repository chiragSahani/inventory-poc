import { beforeEach, describe, expect, it } from "vitest";
import { startSession } from "./auth";
import { checkLine, draftAmounts, newLineDraft, sumDrafts, toInvoiceLine } from "./invoiceEditor";

const line = (over: Partial<ReturnType<typeof newLineDraft>> = {}): ReturnType<typeof newLineDraft> => ({ ...newLineDraft(), description: "Pad", qty: "4", rate: "250", ...over });

describe("checkLine", () => {
  it("should ask for what is missing", () => {
    const e = checkLine(newLineDraft(), true);
    expect(Object.keys(e).sort()).toEqual(["description", "partId", "qty"]);
  });
  it("should reject a bad rate and a bad HSN", () => {
    const e = checkLine(line({ rate: "12.345", hsn: "12", partId: "SP-1" }), true);
    expect(e.rate).toMatch(/rupees/);
    expect(e.hsn).toMatch(/4 to 8/);
  });
  it("should not need a part on a proforma line", () => {
    expect(checkLine(line(), false)).toEqual({});
  });
});

describe("toInvoiceLine", () => {
  beforeEach(() => {
    startSession({ accessToken: "t", user: { id: "u1", name: "Asha", role: "admin" } });
  });

  it("should send a plain line plainly and add the extras only when they are set", () => {
    expect(toInvoiceLine(line({ partId: "SP-1" }))).toEqual({ description: "Pad", partId: "SP-1", qty: 4, rate: 250 });
    expect(toInvoiceLine(line({ partId: "SP-1", hsn: "8708", gstRate: "18", confidence: 82 }))).toEqual({ description: "Pad", partId: "SP-1", qty: 4, rate: 250, hsn: "8708", gstRate: 18, confidence: 82 });
  });
  it("should send no rate or GST when a manager saves a line", () => {
    startSession({ accessToken: "t", user: { id: "u1", name: "Asha", role: "manager" } });
    expect(toInvoiceLine(line({ partId: "SP-1", gstRate: "18" }))).toEqual({ description: "Pad", partId: "SP-1", qty: 4, rate: null });
  });
  it("should drop the confidence when the line has no part", () => {
    expect(toInvoiceLine(line({ confidence: 90 }))).not.toHaveProperty("confidence");
  });
});

describe("amounts", () => {
  it("should work out taxable value, GST and total, and add up the lines", () => {
    expect(draftAmounts(line({ gstRate: "18" }))).toEqual({ taxable: 1000, gst: 180, total: 1180 });
    expect(sumDrafts([line({ gstRate: "18" }), line({ qty: "2", rate: "100" })])).toEqual({ taxable: 1200, gst: 180, total: 1380 });
    expect(draftAmounts(line({ qty: "" }))).toEqual({ taxable: 0, gst: 0, total: 0 });
  });
});
