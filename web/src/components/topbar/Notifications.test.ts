import { describe, expect, it } from "vitest";
import { notificationItems } from "./Notifications";

const counts = { requests: 6, lowStock: 14, outOfStock: 2, invoices: 3 };

describe("notificationItems", () => {
  it("should list what needs someone, with out of stock apart from the rest of the low parts", () => {
    expect(notificationItems(counts, "admin").map((i) => i.text)).toEqual([
      "6 requests are waiting for approval",
      "2 parts are out of stock",
      "12 parts are low",
      "3 invoices to review",
    ]);
  });

  it("should say it in the singular for one, and leave out what a storekeeper can't act on", () => {
    expect(notificationItems({ requests: 1, lowStock: 1, outOfStock: 1, invoices: 1 }, "store").map((i) => i.text)).toEqual(["1 part is out of stock"]);
  });

  it("should be empty when there is nothing to do", () => {
    expect(notificationItems({ requests: 0, lowStock: 0, outOfStock: 0, invoices: 0 }, "admin")).toEqual([]);
  });
});
