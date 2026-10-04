import { describe, expect, it } from "vitest";
import { isOlderThanADay, whenOf } from "./format";
import { availability } from "./requests";

describe("stock availability for a request", () => {
  it.each([
    [10, 2, "enough"],
    [2, 2, "enough"],
    [1, 2, "partial"],
    [0, 2, "none"],
    [-1, 2, "none"],
  ])("should be %s when %i are on hand and %i asked for", (onHand, qty, expected) => {
    expect(availability(onHand, qty)).toBe(expected);
  });
});

describe("whenOf", () => {
  const now = new Date(2026, 9, 6, 20, 0);
  const at = (d: Date): string => d.toISOString();
  it("should be relative under a day", () => {
    expect(whenOf(at(new Date(now.getTime() - 30_000)), now)).toBe("just now");
    expect(whenOf(at(new Date(now.getTime() - 25 * 60_000)), now)).toBe("25 min ago");
    expect(whenOf(at(new Date(now.getTime() - 2 * 3_600_000)), now)).toBe("2 h ago");
  });
  it("should say Yesterday with the time, then the date with the time", () => {
    expect(whenOf(at(new Date(2026, 9, 5, 17, 40)), now)).toBe("Yesterday, 5:40 pm");
    expect(whenOf(at(new Date(2026, 9, 4, 17, 40)), now)).toBe("4 Oct, 5:40 pm");
  });
  it("should flag requests older than 24 hours", () => {
    expect(isOlderThanADay(at(new Date(now.getTime() - 23 * 3_600_000)), now)).toBe(false);
    expect(isOlderThanADay(at(new Date(now.getTime() - 25 * 3_600_000)), now)).toBe(true);
  });
});
