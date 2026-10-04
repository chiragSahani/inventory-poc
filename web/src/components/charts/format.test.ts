import { describe, expect, it } from "vitest";
import { formatCompactInr, formatCount, formatInr } from "./format";

describe("chart number formats", () => {
  it("should group rupees the Indian way in full", () => {
    expect(formatInr(124800)).toBe("₹1,24,800");
  });

  it("should shorten to k, L and Cr on axes, without a trailing .0", () => {
    expect(formatCompactInr(850)).toBe("₹850");
    expect(formatCompactInr(12000)).toBe("₹12k");
    expect(formatCompactInr(120000)).toBe("₹1.2L");
    expect(formatCompactInr(3400000)).toBe("₹34L");
    expect(formatCompactInr(34000000)).toBe("₹3.4Cr");
    expect(formatCompactInr(-250000)).toBe("-₹2.5L");
  });

  it("should group counts the Indian way", () => {
    expect(formatCount(1248000)).toBe("12,48,000");
  });
});
