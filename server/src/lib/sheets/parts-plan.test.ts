import { describe, expect, it } from "vitest";

import type {
  ExistingPartKey,
  ImportMapping,
} from "../../types/part-import.types.js";
import { planRows, type PlanContext } from "./parts-plan.js";

const mapping: ImportMapping = {
  headerRow: 1,
  fields: {
    name: 0,
    partNo: 1,
    qty: 2,
    price: 3,
    criticality: 4,
    tracking: 5,
    supplier: 6,
    leadDays: 7,
  },
};

const HEADER = [
  "Name",
  "Part No",
  "Qty",
  "Price",
  "VED",
  "Track",
  "Supplier",
  "Lead",
];

const part = (over: Partial<ExistingPartKey> = {}): ExistingPartKey => ({
  sku: "SP-0001",
  name: "Bearing",
  partNo: "B-1",
  hasPrice: false,
  ...over,
});

function plan(
  rows: unknown[][],
  ctx: Partial<PlanContext> = {},
): ReturnType<typeof planRows> {
  const full: PlanContext = {
    existing: [],
    suppliers: [],
    onHand: new Map(),
    ...ctx,
  };
  return planRows([HEADER, ...rows], mapping, full);
}

describe("planRows", () => {
  it("should add a new named row", () => {
    const [row] = plan([["Bearing", "B-1", 5]]);
    expect(row.action).toBe("add");
    expect(row.row).toBe(2);
    expect(row.data.qty).toBe(5);
  });

  it("should error on an empty name", () => {
    const [row] = plan([[null, "B-1", 5]]);
    expect(row.action).toBe("error");
    expect(row.errors).toEqual(["Name is empty."]);
  });

  it("should error on a name with only symbols", () => {
    expect(plan([["---", null, 1]])[0].action).toBe("error");
  });

  it.each([
    ["2.5", "Quantity"],
    ["abc", "Quantity"],
    ["-3", "Quantity"],
  ])("should error on qty %s", (qty, label) => {
    const [row] = plan([["Seal", null, qty]]);
    expect(row.action).toBe("error");
    expect(row.errors[0]).toContain(label);
  });

  it("should error on a bad price", () => {
    const [row] = plan([["Seal", null, 1, "free"]]);
    expect(row.errors[0]).toContain("Price");
  });

  it("should warn and default on unknown criticality and tracking", () => {
    const [row] = plan([["Seal", null, 1, null, "zzz", "q"]]);
    expect(row.action).toBe("add");
    expect(row.warnings).toHaveLength(2);
    expect(row.data.criticality).toBeUndefined();
    expect(row.data.tracking).toBeUndefined();
  });

  it("should skip a repeat of an earlier row", () => {
    const rows = plan([
      ["Seal", "S1", 1],
      ["SEAL", "s-1", 2],
    ]);
    expect(rows[1].action).toBe("skip");
    expect(rows[1].warnings).toContain("Repeats row 2.");
  });

  it("should skip a repeat of an earlier error row", () => {
    const rows = plan([
      ["Seal", null, "abc"],
      ["Seal", null, 2],
    ]);
    expect(rows[1].warnings).toContain("Repeats row 2.");
  });

  it("should update when exactly one existing part matches", () => {
    const [row] = plan([["bearing", "b1", 5]], { existing: [part()] });
    expect(row.action).toBe("update");
    expect(row.sku).toBe("SP-0001");
  });

  it("should match an empty part number to a part without one", () => {
    const [row] = plan([["Bearing", null, 0]], {
      existing: [part({ partNo: null })],
    });
    expect(row.action).toBe("update");
  });

  it("should skip when two existing parts share the key", () => {
    const [row] = plan([["Bearing", "B-1"]], {
      existing: [part(), part({ sku: "SP-0002" })],
    });
    expect(row.action).toBe("skip");
    expect(row.warnings[0]).toContain("SP-0001, SP-0002");
  });

  it("should warn when a part number belongs to another existing part", () => {
    const [row] = plan([["Washer", "B-1"]], { existing: [part()] });
    expect(row.action).toBe("add");
    expect(row.warnings[0]).toBe(
      "Part number B-1 is already used by SP-0001 (Bearing).",
    );
  });

  it("should warn when a part number belongs to an earlier row", () => {
    const rows = plan([
      ["Washer", "W1"],
      ["Gasket", "w-1"],
    ]);
    expect(rows[1].warnings).toEqual([
      "Part number w-1 is already used by row 2.",
    ]);
  });

  it("should drop blank mapped cells and skip blank rows", () => {
    const rows = plan([["Seal"], [null, null, null], ["Pin"]]);
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[0].data)).toEqual(["name"]);
    expect(rows[1].row).toBe(4);
  });

  it("should ignore a price of 0 with a warning", () => {
    const [row] = plan([["Seal", null, 1, 0]]);
    expect(row.warnings).toEqual(["Price 0 ignored."]);
    expect(row.applyPrice).toBe(false);
  });

  it("should round a price with more than 2 decimals", () => {
    const [row] = plan([["Seal", null, 1, "12.345"]]);
    expect(row.data.price).toBe(12.35);
    expect(row.warnings).toEqual(["Price rounded to 12.35."]);
  });

  it("should fill price only when the existing part has none", () => {
    const rows = plan(
      [
        ["Bearing", "B-1", 0, 40],
        ["Seal", null, 0, 40],
      ],
      {
        existing: [
          part(),
          part({ sku: "SP-0002", name: "Seal", partNo: null, hasPrice: true }),
        ],
      },
    );
    expect(rows[0].applyPrice).toBe(true);
    expect(rows[1].applyPrice).toBe(false);
    expect(rows[1].warnings).toContain(
      "Price not changed; this part already has a price.",
    );
  });

  it("should warn when the sheet qty differs from on-hand on update", () => {
    const [row] = plan([["Bearing", "B-1", 9]], {
      existing: [part()],
      onHand: new Map([["SP-0001", 4]]),
    });
    expect(row.warnings).toEqual([
      "Stock is 4 in the app; the sheet says 9. Stock was not changed.",
    ]);
  });

  it("should resolve suppliers and warn on unknown or duplicate names", () => {
    const suppliers = [
      { id: "a", nameLc: "acme" },
      { id: "b", nameLc: "twin" },
      { id: "c", nameLc: "twin" },
    ];
    const rows = plan(
      [
        ["P1", null, 0, null, null, null, " ACME "],
        ["P2", null, 0, null, null, null, "nobody"],
        ["P3", null, 0, null, null, null, "Twin"],
      ],
      { suppliers },
    );
    expect(rows[0].supplierId).toBe("a");
    expect(rows[1].warnings[0]).toContain("not found");
    expect(rows[2].warnings[0]).toContain("More than one supplier");
  });

  it("should warn on a bad lead days value", () => {
    const [row] = plan([["Seal", null, 0, null, null, null, null, "x"]]);
    expect(row.warnings).toEqual([
      'Lead days "x" must be a whole number. Left blank.',
    ]);
  });

  it("should reject more than 5000 rows", () => {
    const rows = Array.from({ length: 5001 }, (_, i) => [`Part ${i}`]);
    expect(() => plan(rows)).toThrow(/5,000/);
    expect(plan(rows.slice(0, 5000))).toHaveLength(5000);
  });
});
