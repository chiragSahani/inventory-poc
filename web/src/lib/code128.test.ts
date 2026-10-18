import {
  BinaryBitmap,
  BitArray,
  Code128Reader,
  HybridBinarizer,
  QRCodeReader,
  RGBLuminanceSource,
} from "@zxing/library";
import { describe, expect, it } from "vitest";
import { code128, code128Modules } from "./code128";
import { loadQr } from "./qr";

function readCode128(modules: boolean[]): string {
  const row = new BitArray(modules.length + 20);
  modules.forEach((on, x) => on && row.set(x + 10));
  return new Code128Reader().decodeRow(0, row, new Map()).getText();
}

// Rebuilds the module grid from the SVG path, so the markup itself is what gets read.
function readQrSvg(svg: string): string {
  const size = Number(/viewBox="0 0 (\d+) /.exec(svg)?.[1]);
  const scale = 4;
  const side = (size + 8) * scale;
  const pixels = new Int32Array(side * side).fill(0xffffff);
  for (const [, x, y] of svg.matchAll(/M(\d+) (\d+)h1/g)) {
    for (let dy = 0; dy < scale; dy++)
      for (let dx = 0; dx < scale; dx++)
        pixels[((Number(y) + 4) * scale + dy) * side + (Number(x) + 4) * scale + dx] = 0;
  }
  const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels, side, side)));
  return new QRCodeReader().decode(bitmap).getText();
}

describe("code128", () => {
  it.each(["SP-0142", "BRG_6205.A", "a", "0000000000", "x-y_z.9"])("should read back as %s", (code) => {
    expect(readCode128(code128Modules(code))).toBe(code);
  });

  it("should encode every printable character in code set B", () => {
    const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i))
      .join("")
      .trim();
    expect(readCode128(code128Modules(all))).toBe(all);
  });

  it("should be 11 modules per symbol plus a 13-module stop", () => {
    expect(code128Modules("SP-1")).toHaveLength(11 * (1 + 4 + 1) + 13);
  });

  it("should draw bars and the code under them", () => {
    const svg = code128("SP-0142");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain(">SP-0142</text>");
  });
});

describe("QR code", () => {
  it.each(["SP-0142", "BRG_6205.A", "SP-99999"])(
    "should read back as %s from the drawn SVG",
    async (code) => {
      const draw = await loadQr();
      expect(readQrSvg(draw(code))).toBe(code);
    },
  );
});
