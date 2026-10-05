import { describe, expect, it } from "vitest";

import { aliasKey, suggestPart } from "./invoice-match.js";

const parts = [
  { id: "SP-1", name: "Brake pad set, front", partNo: "BP-2210" },
  { id: "SP-2", name: "Oil filter", partNo: null },
  { id: "SP-3", name: "Brake disc, front", partNo: "BD-77" },
];

describe("synonyms and learned names", () => {
  it("should treat words that mean the same as the same word", () => {
    expect(suggestPart("Bush element oil", parts)?.partId).toBe("SP-2");
    expect(suggestPart("Front brake lining", parts)?.partId).toBe("SP-1");
    expect(suggestPart("Rotor front brake", parts)?.partId).toBe("SP-3");
  });

  it("should use what was learned for the exact same description, ahead of any guess", () => {
    const learned = new Map([[aliasKey("Mahle OX-188 (ctg)"), "SP-2"]]);
    expect(suggestPart("Mahle OX-188 (ctg)", parts, learned)).toEqual({ partId: "SP-2", name: "Oil filter", confidence: 98 });
    expect(suggestPart("Mahle OX-188 (ctg)", parts)).toBeNull();
  });
});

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
