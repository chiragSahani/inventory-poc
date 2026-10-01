import { describe, expect, it } from "vitest";

import { forecast, type StockMove } from "./forecast.js";

const DAY_MS = 86_400_000;
const since = new Date("2026-01-01T00:00:00Z");
const nowAfter = (weeks: number): Date =>
  new Date(since.getTime() + weeks * 7 * DAY_MS);
const issue = (day: number, units: number): StockMove => ({
  qty: -units,
  created_at: new Date(since.getTime() + day * DAY_MS),
});
const weekly = (weekIdx: number[], units: number): StockMove[] =>
  weekIdx.map((w) => issue(w * 7, units));

describe("forecast", () => {
  it("should report idle with zero rate when there are no issues", () => {
    const r = forecast([], since, nowAfter(6));
    expect(r).toEqual({
      weeks: [0, 0, 0, 0, 0, 0],
      events: 0,
      rate: 0,
      pattern: "idle",
      conf: "—",
    });
  });

  it("should use exponential smoothing with weight 0.3 when issued in at least half the weeks", () => {
    const moves = [...weekly([0, 1, 2, 3, 4, 5, 6], 10), issue(49, 20)];
    const r = forecast(moves, since, nowAfter(8));
    expect(r.pattern).toBe("steady");
    expect(r.rate).toBeCloseTo((0.3 * 20 + 0.7 * 10) / 7, 10);
    expect(r.conf).toBe("High");
  });

  it("should treat exactly half the weeks as steady when issues hit 2 of 4 weeks", () => {
    const r = forecast(weekly([1, 3], 10), since, nowAfter(4));
    expect(r.pattern).toBe("steady");
  });

  it("should use average lot size over average gap when demand is occasional", () => {
    const r = forecast(weekly([0, 4, 9], 10), since, nowAfter(10));
    const movingAverage = 10 / 28;
    expect(r.pattern).toBe("occasional");
    expect(r.rate).toBeCloseTo(30 / 70, 10);
    expect(r.rate).not.toBeCloseTo(movingAverage, 3);
  });

  it("should flag rising and blend with recent rate when last 4 weeks exceed 1.6x average with 3 or more events", () => {
    const r = forecast(weekly([6, 7, 8, 9], 10), since, nowAfter(10));
    expect(r.pattern).toBe("rising");
    expect(r.rate).toBeCloseTo(0.5 * (40 / 28) + 0.5 * (40 / 70), 10);
    expect(r.conf).toBe("Medium");
  });

  it("should flag slowing and blend with recent rate when last 4 weeks fall below 0.4x average with 3 or more events", () => {
    const r = forecast(weekly([0, 1, 2], 10), since, nowAfter(10));
    expect(r.pattern).toBe("slowing");
    expect(r.rate).toBeCloseTo(0.7 * (30 / 70), 10);
  });

  it("should not override to rising when there are fewer than 3 events", () => {
    const r = forecast(weekly([8, 9], 10), since, nowAfter(10));
    expect(r.pattern).toBe("occasional");
    expect(r.rate).toBeCloseTo(20 / 70, 10);
  });

  it("should not override to slowing when there are fewer than 3 events", () => {
    const r = forecast(weekly([0, 1], 10), since, nowAfter(10));
    expect(r.pattern).toBe("occasional");
    expect(r.rate).toBeCloseTo(20 / 70, 10);
  });

  it.each([
    [1, "Low"],
    [2, "Low"],
    [3, "Medium"],
    [5, "Medium"],
    [6, "High"],
    [9, "High"],
  ])(
    "should give confidence for %i events when counting issues (%s)",
    (n, conf) => {
      const moves = Array.from({ length: n }, () => issue(0, 1));
      expect(forecast(moves, since, nowAfter(4)).conf).toBe(conf);
    },
  );

  it("should ignore positive-qty receipts when computing events and totals", () => {
    const moves = [
      { qty: 50, created_at: since },
      issue(0, 5),
      { qty: 20, created_at: since },
    ];
    const r = forecast(moves, since, nowAfter(4));
    expect(r.events).toBe(1);
    expect(r.weeks).toEqual([5, 0, 0, 0]);
  });

  it("should bucket day 0 into week 0 and day 6 into week 0 when bucketing", () => {
    const r = forecast([issue(0, 1), issue(6, 2)], since, nowAfter(4));
    expect(r.weeks).toEqual([3, 0, 0, 0]);
  });

  it("should bucket exactly 7 days into week 1 when bucketing", () => {
    const r = forecast([issue(7, 4)], since, nowAfter(4));
    expect(r.weeks).toEqual([0, 4, 0, 0]);
  });

  it("should clamp moves before since to week 0 when bucketing", () => {
    const r = forecast([issue(-10, 3)], since, nowAfter(4));
    expect(r.weeks).toEqual([3, 0, 0, 0]);
  });

  it("should clamp moves after now to the last week when bucketing", () => {
    const r = forecast([issue(90, 3)], since, nowAfter(4));
    expect(r.weeks).toEqual([0, 0, 0, 3]);
  });

  it("should accept ISO string created_at when bucketing", () => {
    const move: StockMove = { qty: -2, created_at: "2026-01-09T00:00:00Z" };
    expect(forecast([move], since, nowAfter(4)).weeks).toEqual([0, 2, 0, 0]);
  });

  it("should use a minimum of 4 weeks when the window is shorter", () => {
    expect(forecast([], since, since).weeks).toHaveLength(4);
    expect(forecast([], since, nowAfter(2)).weeks).toHaveLength(4);
  });

  it("should round partial weeks up when sizing the window", () => {
    const now = new Date(since.getTime() + 29 * DAY_MS);
    expect(forecast([], since, now).weeks).toHaveLength(5);
  });

  it("should give a different result when the same moves use a different since", () => {
    const moves = weekly([0, 1, 2, 3, 4, 5], 10);
    const now = nowAfter(6);
    const later = new Date(since.getTime() + 21 * DAY_MS);
    const a = forecast(moves, since, now);
    const b = forecast(moves, later, now);
    expect(b.weeks).not.toEqual(a.weeks);
    expect(b.weeks).toHaveLength(4);
    expect(a.weeks).toHaveLength(6);
  });

  it("should count only the negative-qty issue moves it is given when a stockout stretch exists because callers exclude unfulfillable requests", () => {
    const moves = [issue(0, 10), issue(7, 10), issue(35, 10)];
    const r = forecast(moves, since, nowAfter(6));
    expect(r.weeks).toEqual([10, 10, 0, 0, 0, 10]);
    expect(r.events).toBe(3);
    expect(r.weeks.reduce((a, v) => a + v, 0)).toBe(30);
  });
});
