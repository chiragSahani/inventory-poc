import { describe, expect, it } from "vitest";
import { orderMessage, orderQty } from "./lowStock";

describe("orderMessage", () => {
  it("should number each part with its quantity and put the part number below", () => {
    expect(
      orderMessage([
        { name: "Fan belt", partNo: "FB-220", qty: 8 },
        { name: "Air filter", partNo: "AF-1", qty: 1200 },
      ]),
    ).toBe(
      "Accretion Industries – parts to order (2)\n\n1. Fan belt × 8\n   FB-220\n2. Air filter × 1,200\n   AF-1",
    );
  });
});

describe("orderQty", () => {
  it("should use what was typed when it is a whole number of at least 1", () => {
    expect(orderQty("12", 8)).toBe(12);
  });

  it("should fall back to the suggestion when the box is empty, zero or not a whole number", () => {
    expect(orderQty(undefined, 8)).toBe(8);
    expect(orderQty("", 8)).toBe(8);
    expect(orderQty("0", 8)).toBe(8);
    expect(orderQty("2.5", 8)).toBe(8);
  });
});
