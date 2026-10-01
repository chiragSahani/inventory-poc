import QRCode from "qrcode";
import { describe, expect, it } from "vitest";

import {
  contentStreams,
  hasImages,
  pageCount,
  rects,
} from "../../test/pdf-helpers.js";
import { qrPlacement } from "./geometry.js";
import { darkRuns, qrMatrix } from "./qr.js";
import { renderLabels } from "./render.js";

const round = (n: number): number => Math.round(n * 100) / 100;

describe("renderLabels", () => {
  it("should draw the QR as vector rectangles matching the matrix", async () => {
    const buf = await renderLabels(
      [{ sku: "SP-0001", name: "Bearing" }],
      "thermal",
    );
    const matrix = qrMatrix("SP-0001");
    const at = qrPlacement("thermal", matrix.size);
    const pageHeight = 70.866;
    const want = new Set(
      darkRuns(matrix).map((r) =>
        [
          round((at?.x ?? 0) + r.col * (at?.modulePt ?? 0)),
          round(r.len * (at?.modulePt ?? 0)),
          round(
            pageHeight - ((at?.y ?? 0) + (r.row + 1) * (at?.modulePt ?? 0)),
          ),
        ].join(","),
      ),
    );
    const got = new Set(
      contentStreams(buf)
        .flatMap(rects)
        .map((r) => [round(r.x), round(r.w), round(r.y + r.h)].join(",")),
    );
    expect(QRCode.create("SP-0001").modules.size).toBe(matrix.size);
    expect(got.size).toBeGreaterThan(0);
    for (const key of want) {
      const [x, w] = key.split(",").map(Number);
      expect([...got].some((g) => g.startsWith(`${x},${w},`))).toBe(true);
    }
    expect(hasImages(buf)).toBe(false);
  });

  it("should write an ellipsis for a long name and keep one page per label", async () => {
    const name = "Very long bearing name ".repeat(10);
    const buf = await renderLabels([{ sku: "SP-0001", name }], "thermal");
    expect(pageCount(buf)).toBe(1);
    expect(contentStreams(buf).join("")).toMatch(/<[0-9a-f]*85>/);
  });

  it("should print the rack line when a rack is set", async () => {
    const buf = await renderLabels(
      [{ sku: "SP-0001", name: "Bearing", rack: "A1" }],
      "thermal",
    );
    expect(contentStreams(buf).join("")).toContain("526163");
  });

  it("should omit the rack line when the rack is empty", async () => {
    const buf = await renderLabels(
      [{ sku: "SP-0001", name: "Bearing", rack: "  " }],
      "thermal",
    );
    expect(contentStreams(buf).join("")).not.toContain("526163");
  });
});
