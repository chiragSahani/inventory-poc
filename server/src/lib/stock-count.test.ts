import { describe, expect, it } from "vitest";

import { accuracyPct, dueClasses, varianceValue } from "./stock-count.js";

describe("dueClasses", () => {
  const now = new Date("2026-10-04T00:00:00Z");
  it("should call a class due once its gap has passed, and one never counted due", () => {
    const due = dueClasses({ A: new Date("2026-09-01T00:00:00Z"), B: new Date("2026-08-01T00:00:00Z") }, now);
    expect(due.map((d) => [d.abc, d.due])).toEqual([["A", true], ["B", false], ["C", true]]);
    expect(due[2].lastCountAt).toBeNull();
  });
  it("should not call a class due inside its gap", () => {
    expect(dueClasses({ A: new Date("2026-09-20T00:00:00Z") }, now)[0].due).toBe(false);
  });
});

describe("accuracyPct", () => {
  it("should be the share of lines counted exactly right", () => {
    expect(accuracyPct([{ counted: 5, expected: 5 }, { counted: 4, expected: 5 }, { counted: 0, expected: 0 }, { counted: 9, expected: 9 }])).toBe(75);
    expect(accuracyPct([])).toBeNull();
  });
});

describe("varianceValue", () => {
  it("should give the net and the gross value of what was short or over", () => {
    expect(varianceValue([{ counted: 8, expected: 10, cost: 50 }, { counted: 12, expected: 10, cost: 25.5 }, { counted: 3, expected: 3, cost: 99 }])).toEqual({ net: -49, gross: 151 });
  });
});
