import { describe, expect, it } from "vitest";

import { buckets, pctChange, periodWindows } from "./periods.js";

describe("periodWindows", () => {
  it("should compare a month so far with the same stretch of last month", () => {
    const now = new Date(2026, 9, 10, 15, 0);
    const w = periodWindows("month", now);
    expect(w.from).toEqual(new Date(2026, 9, 1));
    expect(w.prevFrom).toEqual(new Date(2026, 8, 1));
    expect(w.prevTo.getTime() - w.prevFrom.getTime()).toBe(now.getTime() - w.from.getTime());
    expect(w.label).toBe("This month");
    expect(w.prevLabel).toBe("last month");
  });

  it("should start a week on Monday", () => {
    const sunday = new Date(2026, 9, 4, 12, 0);
    expect(periodWindows("week", sunday).from).toEqual(new Date(2026, 8, 28));
    expect(periodWindows("week", new Date(2026, 9, 5, 9, 0)).from).toEqual(new Date(2026, 9, 5));
  });

  it("should start a quarter in January, April, July or October", () => {
    expect(periodWindows("quarter", new Date(2026, 4, 20)).from).toEqual(new Date(2026, 3, 1));
    expect(periodWindows("quarter", new Date(2026, 4, 20)).prevFrom).toEqual(new Date(2026, 0, 1));
  });

  it("should never let the earlier stretch run into the current period", () => {
    const w = periodWindows("month", new Date(2026, 2, 31, 18, 0));
    expect(w.prevTo.getTime()).toBeLessThanOrEqual(w.from.getTime());
  });
});

describe("buckets", () => {
  it("should give a bar per day for a week and per week for a month, the last one cut at now", () => {
    const week = periodWindows("week", new Date(2026, 9, 7, 12, 0));
    expect(buckets("week", week.from, week.to).map((b) => b.label)).toEqual(["Mon", "Tue", "Wed"]);
    const month = periodWindows("month", new Date(2026, 9, 10, 12, 0));
    const b = buckets("month", month.from, month.to);
    expect(b).toHaveLength(2);
    expect(b[1]?.to).toEqual(month.to);
  });
});

describe("pctChange", () => {
  it("should give the percent change to one place, and nothing without a previous value", () => {
    expect(pctChange(112, 100)).toBe(12);
    expect(pctChange(50, 80)).toBe(-37.5);
    expect(pctChange(10, 0)).toBeNull();
  });
});
