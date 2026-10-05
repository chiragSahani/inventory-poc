import { describe, expect, it } from "vitest";
import { formatDelta, formatDeltaPct, formatINR, formatINRAxis, formatNumber, formatPercent, formatRelative } from "./format";

describe("formatINR", () => {
  it("should write the full Indian-grouped value below a lakh, even when compact", () => {
    expect(formatINR(64300, { compact: true })).toBe("₹64,300");
    expect(formatINR(124800)).toBe("₹1,24,800");
  });
  it("should shorten to L and Cr from a lakh up when compact", () => {
    expect(formatINR(124000, { compact: true })).toBe("₹1.24L");
    expect(formatINR(1740000, { compact: true })).toBe("₹17.4L");
    expect(formatINR(34000000, { compact: true })).toBe("₹3.4Cr");
    expect(formatINR(-250000, { compact: true })).toBe("-₹2.5L");
  });
});

describe("formatINRAxis", () => {
  it("should use K under a lakh and L above, without a trailing .0", () => {
    expect([0, 1500, 3000, 6000].map(formatINRAxis)).toEqual(["₹0", "₹1.5K", "₹3K", "₹6K"]);
    expect([100000, 150000, 20000000].map(formatINRAxis)).toEqual(["₹1L", "₹1.5L", "₹2Cr"]);
  });
});

describe("formatNumber and formatPercent", () => {
  it("should group in the Indian way", () => expect(formatNumber(124800)).toBe("1,24,800"));
  it("should keep one decimal under 100 and none from 100", () => {
    expect(formatPercent(58.7)).toBe("58.7%");
    expect(formatPercent(100.4)).toBe("100%");
    expect(formatPercent(12)).toBe("12%");
  });
});

describe("formatDelta", () => {
  it("should keep falling stock value neutral and a rising one successful", () => {
    expect(formatDeltaPct(-5, "up")).toEqual({ text: "5%", tone: "neutral", icon: "down" });
    expect(formatDeltaPct(12, "up")).toEqual({ text: "12%", tone: "success", icon: "up" });
  });
  it("should warn when consumption rises and flag danger when asked", () => {
    expect(formatDelta(125, 100, "down").tone).toBe("warning");
    expect(formatDelta(125, 100, "down", "danger").tone).toBe("danger");
  });
  it("should say New when there is nothing to compare with", () => expect(formatDelta(5, 0, "up").text).toBe("New"));
});

describe("formatRelative", () => {
  const now = new Date("2026-10-05T12:00:00Z");
  it("should count hours under a day", () => expect(formatRelative("2026-10-05T10:00:00Z", now)).toBe("2 h ago"));
  it("should give the day, and the year only when it differs", () => {
    expect(formatRelative("2026-10-04T08:00:00Z", now)).toBe("4 Oct");
    expect(formatRelative("2025-10-04T08:00:00Z", now)).toBe("4 Oct 2025");
  });
});
