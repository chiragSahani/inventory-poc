import { describe, expect, it } from "vitest";

import { stockAlert, stockLevel } from "./stock-alert.js";

describe("stockLevel", () => {
  it("should be out when nothing is on hand", () => {
    expect(stockLevel(0, 5)).toBe("out");
    expect(stockLevel(-1, 0)).toBe("out");
  });

  it("should be low at or under the reorder level only when one is set", () => {
    expect(stockLevel(5, 5)).toBe("low");
    expect(stockLevel(6, 5)).toBe("ok");
    expect(stockLevel(1, 0)).toBe("ok");
  });
});

describe("stockAlert", () => {
  it("should alert when a part gets worse", () => {
    expect(stockAlert("ok", "low")).toBe("low");
    expect(stockAlert("ok", "out")).toBe("out");
    expect(stockAlert("low", "out")).toBe("out");
  });

  it("should stay quiet when a part stays the same or gets better", () => {
    expect(stockAlert("low", "low")).toBeNull();
    expect(stockAlert("out", "out")).toBeNull();
    expect(stockAlert("out", "low")).toBeNull();
    expect(stockAlert("low", "ok")).toBeNull();
  });
});
