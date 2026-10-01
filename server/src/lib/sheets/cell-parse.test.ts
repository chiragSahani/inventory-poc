import { describe, expect, it } from "vitest";

import {
  parseAmount,
  parseCriticality,
  parseTracking,
  parseWhole,
} from "./cell-parse.js";

describe("parseAmount", () => {
  it.each([
    ["1,250", 1250],
    ["₹ 45.50", 45.5],
    ["Rs.12", 12],
    ["rs 7", 7],
    ["INR 3", 3],
    [12, 12],
  ])("should read %s as %s", (input, expected) => {
    expect(parseAmount(input)).toEqual({ kind: "ok", value: expected });
  });

  it.each(["-3", "abc", "1.2.3", -4, Number.NaN])(
    "should reject %s",
    (input) => {
      expect(parseAmount(input)).toEqual({ kind: "bad" });
    },
  );

  it.each([null, "", "   "])("should treat %j as blank", (input) => {
    expect(parseAmount(input)).toEqual({ kind: "blank" });
  });
});

describe("parseWhole", () => {
  it("should reject a fraction and an oversize value", () => {
    expect(parseWhole("2.5", 1000000).kind).toBe("bad");
    expect(parseWhole(1000001, 1000000).kind).toBe("bad");
    expect(parseWhole("1000000", 1000000).kind).toBe("ok");
  });
});

describe("criticality and tracking", () => {
  it("should read by first letter", () => {
    expect(parseCriticality("vital")).toEqual({ kind: "ok", value: "Vital" });
    expect(parseCriticality("E")).toEqual({ kind: "ok", value: "Essential" });
    expect(parseCriticality("desirable")).toEqual({
      kind: "ok",
      value: "Desirable",
    });
    expect(parseCriticality("x").kind).toBe("bad");
    expect(parseTracking("Serial")).toEqual({ kind: "ok", value: "serial" });
    expect(parseTracking("bulk")).toEqual({ kind: "ok", value: "bulk" });
    expect(parseTracking("q").kind).toBe("bad");
    expect(parseTracking("").kind).toBe("blank");
  });
});
