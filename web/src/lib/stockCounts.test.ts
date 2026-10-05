import { afterEach, describe, expect, it } from "vitest";
import { loadWaiting, storeWaiting, variancePhrase } from "./stockCounts";

afterEach(() => localStorage.clear());

describe("variancePhrase", () => {
  it("should say short, over or matches in plain words", () => {
    expect(variancePhrase(-2)).toBe("Short by 2");
    expect(variancePhrase(3)).toBe("Over by 3");
    expect(variancePhrase(0)).toBe("Matches");
  });
});

describe("the waiting list", () => {
  it("should keep counts made offline and give them back", () => {
    expect(loadWaiting()).toEqual([]);
    storeWaiting([{ countId: "CNT-001", sku: "SP-1", counted: 4 }]);
    expect(loadWaiting()).toEqual([{ countId: "CNT-001", sku: "SP-1", counted: 4 }]);
  });
  it("should survive a broken value", () => {
    localStorage.setItem("count.waiting", "{nope");
    expect(loadWaiting()).toEqual([]);
  });
});
