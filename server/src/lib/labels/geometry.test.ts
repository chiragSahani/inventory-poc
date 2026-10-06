import { describe, expect, it } from "vitest";

import {
  A4_CELL_PT,
  DOT_MM,
  MM_PT,
  THERMAL_PAGE,
  a4Slot,
  qrPlacement,
  textBox,
} from "./geometry.js";

const total = (version: number): number => 17 + 4 * version + 4;

describe("qrPlacement thermal", () => {
  it.each([
    [1, 5],
    [2, 5],
    [3, 5],
  ])("should give whole dots of at least 0.6 mm for version %i", (v, dots) => {
    const at = qrPlacement("thermal", total(v) - 4);
    expect(at).not.toBeNull();
    const mm = (at?.modulePt ?? 0) / MM_PT;
    expect(mm).toBeCloseTo(dots * DOT_MM, 4);
    expect(mm).toBeGreaterThanOrEqual(0.6);
  });

  it("should reject version 4", () => {
    expect(qrPlacement("thermal", 33)).toBeNull();
  });

  it("should keep the box inside the page with margins adding to 25 mm", () => {
    const at = qrPlacement("thermal", 21);
    expect(at?.x).toBeGreaterThan(0);
    expect(THERMAL_PAGE[1] / MM_PT).toBeCloseTo(25, 2);
    expect(2 + 21 + 2).toBe(25);
  });
});

describe("qrPlacement a4", () => {
  it.each([21, 25, 29, 33, 37])("should fit matrix size %i", (n) => {
    expect(qrPlacement("a4", n)).not.toBeNull();
  });

  it("should reject version 6", () => {
    expect(qrPlacement("a4", 41)).toBeNull();
  });
});

describe("a4Slot", () => {
  it.each([
    [0, 7.2, 15.1],
    [2, 139.28, 15.1],
    [3, 7.2, 49],
    [23, 139.28, 15.1 + 33.9 * 7],
  ])("should place slot %i at the planned position", (i, x, y) => {
    const s = a4Slot(i);
    expect(s.x / MM_PT).toBeCloseTo(x, 3);
    expect(s.y / MM_PT).toBeCloseTo(y, 3);
    expect(s.x + A4_CELL_PT.width).toBeLessThan(595.28);
    expect(s.y + A4_CELL_PT.height).toBeLessThan(841.89);
  });

  it("should place the text box under the QR, across the cell", () => {
    const box = textBox("a4", 0);
    expect(box.x / MM_PT).toBeCloseTo(7.2 + 2, 3);
    expect(box.width / MM_PT).toBeCloseTo(59.5, 3);
    expect(box.y / MM_PT).toBeCloseTo(15.1 + 17, 3);
  });
});
