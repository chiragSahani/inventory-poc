import { describe, expect, it } from "vitest";
import { createBurstDetector } from "./scanner";

function type(detector: ReturnType<typeof createBurstDetector>, text: string, gap: number, start = 1000): string | null {
  let at = start;
  let result: string | null = null;
  for (const ch of text) {
    result = detector.push(ch, at);
    at += gap;
  }
  return result ?? detector.push("Enter", at);
}

describe("scanner burst detection", () => {
  it("should return the code when 4 or more characters arrive under 40ms apart and Enter follows", () => {
    expect(type(createBurstDetector(), "SP-0001", 10)).toBe("SP-0001");
  });

  it("should ignore slow typing even when it ends with Enter", () => {
    expect(type(createBurstDetector(), "SP-0001", 120)).toBeNull();
  });

  it("should ignore a burst shorter than 4 characters", () => {
    expect(type(createBurstDetector(), "AB1", 5)).toBeNull();
  });

  it("should accept a code that starts after earlier slow typing", () => {
    const d = createBurstDetector();
    d.push("x", 1000);
    d.push("y", 2000);
    expect(type(d, "ACC-1", 8, 3000)).toBe("ACC-1");
  });

  it("should start fresh after each code", () => {
    const d = createBurstDetector();
    expect(type(d, "SP-0001", 10)).toBe("SP-0001");
    expect(type(d, "SP-0002", 10, 5000)).toBe("SP-0002");
  });

  it("should ignore keys that are not single characters", () => {
    const d = createBurstDetector();
    d.push("S", 1000);
    d.push("Shift", 1005);
    d.push("P", 1010);
    d.push("-", 1015);
    d.push("1", 1020);
    expect(d.push("Enter", 1025)).toBe("SP-1");
  });
});
