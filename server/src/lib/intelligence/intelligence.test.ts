import { describe, expect, it } from "vitest";

import { classifyAbc } from "./abc.js";
import { weightedAverageCost } from "./cost.js";
import { explainCover } from "./explain.js";
import { classifyMovement } from "./movement.js";
import { daysOfCover, reorderPoint, safetyStock, suggestedOrderQty } from "./reorder.js";
import { DAY_MS, type Move } from "./types.js";
import { usageStats } from "./usage.js";

const NOW = new Date("2026-10-04T12:00:00Z");
const daysAgo = (n: number): Date => new Date(NOW.getTime() - n * DAY_MS);
const move = (type: string, qty: number, ago: number, unit_cost?: number): Move => ({ type, qty, created_at: daysAgo(ago), unit_cost });

// 100 on the shelf 120 days ago, then 2 issued every day for the last `days` days.
const steady = (days: number, perDay = 2): Move[] => [
  move("opening", 400, 120),
  ...Array.from({ length: days }, (_, i) => move("issue", -perDay, i)),
];

describe("usageStats", () => {
  it("should be idle with no issues", () => {
    const u = usageStats([move("opening", 50, 100)], NOW);
    expect(u).toMatchObject({ avgDaily: 0, pattern: "idle", lastIssueAt: null });
  });

  it("should find about 2 a day for a part issued 2 every day, with no spread", () => {
    const u = usageStats(steady(90), NOW);
    expect(u.pattern).toBe("steady");
    expect(u.avgDaily).toBeCloseTo(2, 1);
    expect(u.stdDaily).toBeLessThan(0.5);
    expect(u.issued90).toBe(180);
  });

  it("should weigh the last 30 days above the rest", () => {
    const moves: Move[] = [move("opening", 900, 120)];
    for (let i = 0; i < 90; i++) moves.push(move("issue", i < 30 ? -4 : -1, i));
    const u = usageStats(moves, NOW);
    expect(u.avgDaily).toBeGreaterThan(2.5);
    expect(u.avgDaily).toBeLessThan(4);
  });

  it("should leave out days with nothing on the shelf, so a stockout does not look like low demand", () => {
    const moves: Move[] = [move("opening", 60, 100)];
    for (let i = 0; i < 30; i++) moves.push(move("issue", -2, 99 - i));
    moves.push(move("receive", 200, 30));
    for (let i = 0; i < 30; i++) moves.push(move("issue", -2, 29 - i));
    const withGap = usageStats(moves, NOW);
    expect(withGap.activeDays).toBeLessThan(90);
    expect(withGap.avgDaily).toBeGreaterThan(1.5);
  });

  it("should not use a plain average for a part issued in rare lumps", () => {
    const u = usageStats([move("opening", 100, 200), move("issue", -10, 80), move("issue", -10, 20)], NOW);
    expect(u.pattern).toBe("occasional");
    expect(u.avgDaily).toBeGreaterThan(0);
  });
});

describe("reorder maths", () => {
  it("should set the safety stock from the service level, the spread and the lead time", () => {
    expect(safetyStock("A", 1, 4)).toBe(4);
    expect(safetyStock("B", 1, 4)).toBe(3);
    expect(safetyStock("C", 1, 4)).toBe(2);
  });

  it("should put the reorder point at use over the lead time plus the safety stock", () => {
    expect(reorderPoint(2.4, 6, 4)).toBe(19);
  });

  it("should say how many days the stock covers, and nothing when it isn't used", () => {
    expect(daysOfCover(12, 2.4)).toBeCloseTo(5);
    expect(daysOfCover(12, 0)).toBeNull();
  });

  it("should suggest topping up to twice the reorder point, in whole packs, never below the minimum order", () => {
    expect(suggestedOrderQty({ reorderPoint: 20, avgDaily: 2, onHand: 5, onOrder: 0 })).toBe(35);
    expect(suggestedOrderQty({ reorderPoint: 20, avgDaily: 2, onHand: 5, onOrder: 0, packSize: 12 })).toBe(36);
    expect(suggestedOrderQty({ reorderPoint: 20, avgDaily: 2, onHand: 5, onOrder: 0, moq: 50 })).toBe(50);
  });

  it("should count what is already on order, and suggest nothing when stock and orders cover the point or the part is unused", () => {
    expect(suggestedOrderQty({ reorderPoint: 20, avgDaily: 2, onHand: 5, onOrder: 40 })).toBe(0);
    expect(suggestedOrderQty({ reorderPoint: 0, avgDaily: 0, onHand: 0, onOrder: 0 })).toBe(0);
  });
});

describe("classifyAbc", () => {
  it("should split by running share of value: A to 80%, B to 95%, C the rest, zero value always C", () => {
    const items = [
      { id: "p1", value: 600 },
      { id: "p2", value: 200 },
      { id: "p3", value: 100 },
      { id: "p4", value: 60 },
      { id: "p5", value: 40 },
      { id: "p6", value: 0 },
    ];
    const abc = classifyAbc(items);
    expect(Object.fromEntries(abc)).toEqual({ p1: "A", p2: "A", p3: "B", p4: "B", p5: "C", p6: "C" });
  });

  it("should call a single part A and an empty list nothing", () => {
    expect(classifyAbc([{ id: "x", value: 5 }]).get("x")).toBe("A");
    expect(classifyAbc([]).size).toBe(0);
  });
});

describe("weightedAverageCost", () => {
  it("should average priced receipts by quantity", () => {
    const moves = [move("receive", 10, 30, 100), move("receive", 30, 20, 200)];
    expect(weightedAverageCost(moves)).toBe(175);
  });

  it("should leave the average alone for issues, and bring returns in at the current average", () => {
    const moves = [move("receive", 10, 30, 100), move("issue", -4, 25), move("return", 2, 20), move("receive", 10, 10, 160)];
    expect(weightedAverageCost(moves)).toBeCloseTo((8 * 100 + 10 * 160) / 18, 5);
  });

  it("should use the part's own price when no receipt has one, and nothing when there is none", () => {
    expect(weightedAverageCost([move("opening", 5, 10)], 250)).toBe(250);
    expect(weightedAverageCost([], null)).toBeNull();
  });

  it("should start again from the new price when the shelf had run empty", () => {
    const moves = [move("receive", 5, 40, 100), move("issue", -5, 30), move("receive", 5, 10, 300)];
    expect(weightedAverageCost(moves)).toBe(300);
  });
});

describe("classifyMovement", () => {
  const base = { now: NOW, firstMoveAt: daysAgo(400) };

  it("should call a part dead after 180 days with no issue, or 180 days from first stock if never issued", () => {
    expect(classifyMovement({ ...base, lastIssueAt: daysAgo(200), pattern: "slowing" })).toBe("dead");
    expect(classifyMovement({ ...base, lastIssueAt: null, pattern: "idle" })).toBe("dead");
    expect(classifyMovement({ ...base, lastIssueAt: null, pattern: "idle", firstMoveAt: daysAgo(30) })).toBe("slow");
  });

  it("should respect a different threshold", () => {
    expect(classifyMovement({ ...base, lastIssueAt: daysAgo(100), pattern: "occasional", deadDays: 90 })).toBe("dead");
  });

  it("should call steady and rising parts fast and the rest slow", () => {
    expect(classifyMovement({ ...base, lastIssueAt: daysAgo(1), pattern: "steady" })).toBe("fast");
    expect(classifyMovement({ ...base, lastIssueAt: daysAgo(1), pattern: "rising" })).toBe("fast");
    expect(classifyMovement({ ...base, lastIssueAt: daysAgo(40), pattern: "occasional" })).toBe("slow");
  });
});

describe("explainCover", () => {
  it("should give the usage and the delivery time behind a days-of-cover figure", () => {
    expect(explainCover({ avgDaily: 2.4, leadDays: 6, pattern: "steady" })).toBe(
      "Using about 2.4 a day over the last 90 days; the supplier usually delivers in 6 days.",
    );
  });

  it("should say so when a part isn't used", () => {
    expect(explainCover({ avgDaily: 0, leadDays: 7, pattern: "idle" })).toMatch(/nothing to base a forecast on/);
  });
});
