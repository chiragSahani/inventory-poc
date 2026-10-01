import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";

import {
  decodeCrop,
  mediaBoxes,
  pageStreams,
  parsePage,
  type DeviceRect,
  type PageContent,
} from "../../test/pdf-raster.js";
import type { LabelPart, LabelSize } from "../../types/label.types.js";
import { renderLabels } from "./render.js";

const MM = 72 / 25.4;
const DOT_PT = 72 / 203;
const COLS = [7.2, 73.24, 139.28];

function part(sku: string, extra: Partial<LabelPart> = {}): LabelPart {
  return { sku, name: `Part ${sku}`, partNo: "PN-1", rack: "R1", ...extra };
}

async function pages(
  parts: LabelPart[],
  size: LabelSize,
): Promise<PageContent[]> {
  const pdf = await renderLabels(parts, size);
  const streams = pageStreams(pdf);
  const boxes = mediaBoxes(pdf);
  expect(streams.length).toBe(boxes.length);
  return streams.map((s, i) => parsePage(s, boxes[i][3]));
}

function bbox(rs: DeviceRect[]): DeviceRect {
  return {
    x0: Math.min(...rs.map((r) => r.x0)),
    y0: Math.min(...rs.map((r) => r.y0)),
    x1: Math.max(...rs.map((r) => r.x1)),
    y1: Math.max(...rs.map((r) => r.y1)),
    white: false,
  };
}

const THERMAL_CODES = [
  "SP-0001",
  "ABCDEFGHIJ0123456789",
  "a.b-c_d",
  "legacy-code-30-chars-long-xxxxx",
  "A".repeat(42),
  "a".repeat(42),
];

describe("thermal QR decodes from the PDF vector content", () => {
  it.each(THERMAL_CODES)(
    "should decode %s and keep it in the 2 mm margin box",
    async (sku) => {
      const [page] = await pages([part(sku)], "thermal");
      const crop = { x: 2 * MM, y: 2 * MM, w: 21 * MM, h: 21 * MM };
      const res = decodeCrop(page, crop, 10);
      expect(res.text).toBe(sku);
      const b = bbox(page.fills);
      const eps = 0.01;
      expect(b.x0).toBeGreaterThanOrEqual(2 * MM - eps);
      expect(b.y0).toBeGreaterThanOrEqual(2 * MM - eps);
      expect(b.x1).toBeLessThanOrEqual(23 * MM + eps);
      expect(b.y1).toBeLessThanOrEqual(23 * MM + eps);
      const mod = Math.min(...page.fills.map((r) => r.y1 - r.y0));
      expect(mod / MM).toBeGreaterThanOrEqual(0.6);
      const dots = mod / DOT_PT;
      expect(Math.abs(dots - Math.round(dots))).toBeLessThan(0.01);
      for (const r of page.fills) {
        const x = r.x0 / DOT_PT;
        expect(Math.abs(x - Math.round(x))).toBeLessThan(0.02);
      }
    },
  );

  it("should report whether the bare 2-module quiet zone decodes", async () => {
    const [page] = await pages([part("SP-0001")], "thermal");
    const crop = { x: 2 * MM, y: 2 * MM, w: 21 * MM, h: 21 * MM };
    expect(decodeCrop(page, crop, 10).padNeeded).toBe(false);
  });

  it("should render a legacy 43-char lowercase code as not fitting", () => {
    expect(() => renderLabels([part("a".repeat(43))], "thermal")).toThrow();
  });
});

function slotOrigin(slot: number): { x: number; y: number } {
  return {
    x: COLS[slot % 3] * MM,
    y: (15.1 + 33.9 * Math.floor(slot / 3)) * MM,
  };
}

function cellRects(page: PageContent, slot: number): DeviceRect[] {
  const o = slotOrigin(slot);
  return page.fills.filter(
    (r) =>
      r.x0 >= o.x - 0.5 &&
      r.x1 <= o.x + 63.5 * MM + 0.5 &&
      r.y0 >= o.y - 0.5 &&
      r.y1 <= o.y + 33.9 * MM + 0.5,
  );
}

describe("a4 QR decodes from the PDF vector content", () => {
  const codes = ["SP-0001", "ABCDEFGHIJ0123456789", "a.b-c_d", "x".repeat(30)];
  it.each(codes)("should decode %s in slot 0", async (sku) => {
    const [page] = await pages([part(sku)], "a4");
    const o = slotOrigin(0);
    const crop = {
      x: o.x + 3.95 * MM,
      y: o.y + 3.95 * MM,
      w: 26 * MM,
      h: 26 * MM,
    };
    expect(decodeCrop(page, crop, 8).text).toBe(sku);
    const b = bbox(page.fills);
    expect(b.x1).toBeLessThanOrEqual(o.x + 29.95 * MM + 0.01);
    expect(b.y1).toBeLessThanOrEqual(o.y + 29.95 * MM + 0.01);
    const mod = Math.min(...page.fills.map((r) => r.y1 - r.y0));
    expect(mod / MM).toBeGreaterThanOrEqual(0.6);
  });

  it.each([24, 25, 48, 49])(
    "should decode every QR of an A4 sheet with %i labels",
    async (n) => {
      const parts = Array.from({ length: n }, (_, i) =>
        part(`SP-${String(i + 1).padStart(4, "0")}`),
      );
      const ps = await pages(parts, "a4");
      expect(ps.length).toBe(Math.ceil(n / 24));
      for (let k = 0; k < n; k++) {
        const page = ps[Math.floor(k / 24)];
        const slot = k % 24;
        const o = slotOrigin(slot);
        const crop = {
          x: o.x + 3.95 * MM,
          y: o.y + 3.95 * MM,
          w: 26 * MM,
          h: 26 * MM,
        };
        expect(decodeCrop(page, crop, 8).text).toBe(parts[k].sku);
        const rs = cellRects(page, slot);
        expect(rs.length).toBeGreaterThan(0);
      }
      const lastPageCount = n - 24 * (ps.length - 1);
      const lastRects = ps[ps.length - 1].fills.length;
      const perSlot = Array.from(
        { length: lastPageCount },
        (_, s) => cellRects(ps[ps.length - 1], s).length,
      ).reduce((a, b) => a + b, 0);
      expect(lastRects).toBe(perSlot);
    },
  );

  it("should keep text out of the QR box and inside the cell", async () => {
    const parts = Array.from({ length: 24 }, (_, i) =>
      part(`SP-${i + 1}`, {
        name: "Very long name ".repeat(8),
        rack: "A".repeat(80),
      }),
    );
    const [page] = await pages(parts, "a4");
    const doc = new PDFDocument({ margin: 0 });
    for (const t of page.texts) {
      const col = COLS.findIndex((c) => t.x >= c * MM && t.x < (c + 63.5) * MM);
      expect(col).toBeGreaterThanOrEqual(0);
      const cellLeft = COLS[col] * MM;
      expect(t.x).toBeGreaterThanOrEqual(cellLeft + 31.45 * MM - 0.01);
      const w = doc
        .font(t.font === "F2" ? "Helvetica-Bold" : "Helvetica")
        .fontSize(t.size)
        .widthOfString(t.text);
      expect(t.x + w).toBeLessThanOrEqual(cellLeft + 63.5 * MM + 0.01);
      const row = Math.floor((t.baselineTop - 15.1 * MM) / (33.9 * MM));
      const cellBottom = (15.1 + 33.9 * (row + 1)) * MM;
      expect(t.baselineTop + 0.25 * t.size).toBeLessThanOrEqual(cellBottom);
    }
  });
});

describe("thermal text stays inside the 50x25 mm page", () => {
  const names = [
    "W".repeat(120),
    "Hydraulic cylinder seal kit for the front loader boom. ".repeat(3),
    "Filter (a) \\ b ) (",
    "WWWWWWWWWWWW WWWWWWWWWWWW WWWWWWWWWW WWWWWWWWW",
  ];
  it.each(names)(
    "should keep every text run on the page for %s",
    async (name) => {
      const [page] = await pages(
        [
          part("a".repeat(42), {
            name,
            partNo: "N".repeat(60),
            rack: "R".repeat(60),
          }),
        ],
        "thermal",
      );
      const doc = new PDFDocument({ margin: 0 });
      for (const t of page.texts) {
        expect(t.x).toBeGreaterThanOrEqual(24 * MM - 0.01);
        const w = doc
          .font(t.font === "F2" ? "Helvetica-Bold" : "Helvetica")
          .fontSize(t.size)
          .widthOfString(t.text);
        expect(t.x + w).toBeLessThanOrEqual(50 * MM - 2 * MM + 0.01);
        expect(t.baselineTop + 0.25 * t.size).toBeLessThanOrEqual(25 * MM);
      }
      expect(page.texts.length).toBeGreaterThan(0);
    },
  );
});
