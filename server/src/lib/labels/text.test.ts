import { describe, expect, it } from "vitest";

import { fitLines, toWinAnsi } from "./text.js";

const measure = (s: string): number => s.length * 5;

describe("fitLines", () => {
  it("should keep a short name on one line", () => {
    expect(fitLines("Bearing", 100, 2, measure)).toEqual(["Bearing"]);
  });

  it("should wrap on spaces", () => {
    expect(fitLines("Ball bearing large", 60, 3, measure)).toEqual([
      "Ball bearing",
      "large",
    ]);
  });

  it("should end the last allowed line with an ellipsis", () => {
    const lines = fitLines("aaa bbb ccc ddd eee fff", 40, 2, measure);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith("…")).toBe(true);
    expect(measure(lines[1])).toBeLessThanOrEqual(40);
  });

  it("should break a long unbroken word by characters", () => {
    expect(fitLines("abcdefghijkl", 30, 3, measure)).toEqual([
      "abcdef",
      "ghijkl",
    ]);
  });

  it("should return no lines for empty input", () => {
    expect(fitLines("   ", 30, 2, measure)).toEqual([]);
  });
});

describe("toWinAnsi", () => {
  it("should replace Devanagari with question marks", () => {
    expect(toWinAnsi("नमस्ते")).toMatch(/^\?+$/);
  });

  it("should pass euro and ellipsis through", () => {
    expect(toWinAnsi("€…")).toBe("€…");
  });
});
