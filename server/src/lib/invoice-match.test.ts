import { describe, expect, it } from "vitest";

import { suggestPart } from "./invoice-match.js";

const parts = [
  { id: "SP-1", name: "Brake pad set, front", partNo: "BP-2210" },
  { id: "SP-2", name: "Oil filter", partNo: null },
  { id: "SP-3", name: "Brake disc, front", partNo: "BD-77" },
];

describe("suggestPart", () => {
  it("should trust a part number found in the text", () => {
    expect(suggestPart("BP2210 Pad kit (Bosch)", parts)).toEqual({ partId: "SP-1", name: "Brake pad set, front", confidence: 95 });
  });

  it("should match on shared words and pick the closest part", () => {
    const s = suggestPart("Front brake pad set", parts);
    expect(s?.partId).toBe("SP-1");
    expect(s?.confidence).toBeGreaterThanOrEqual(50);
    expect(s?.confidence).toBeLessThanOrEqual(99);
  });

  it("should say nothing when nothing is close", () => {
    expect(suggestPart("Hydraulic hose 3/4 inch", parts)).toBeNull();
    expect(suggestPart("", parts)).toBeNull();
  });
});
