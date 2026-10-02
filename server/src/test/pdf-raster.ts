import { inflateSync } from "node:zlib";

import jsQRModule from "jsqr";

const jsQR = (
  typeof jsQRModule === "function"
    ? jsQRModule
    : (jsQRModule as { default: typeof jsQRModule.default }).default
) as typeof jsQRModule.default;

export interface DeviceRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  white: boolean;
}

export interface TextRun {
  x: number;
  baselineTop: number;
  size: number;
  font: string;
  text: string;
  hex: string;
}

export interface PageContent {
  height: number;
  fills: DeviceRect[];
  texts: TextRun[];
}

type Matrix = [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function mul(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function tokenize(stream: string): string[] {
  return (
    stream.match(/\[[^\]]*\]|<[0-9a-fA-F]*>|\([^)]*\)|\/\S+|[^\s[\]]+/g) ?? []
  );
}

export function pageStreams(pdf: Buffer): string[] {
  const raw = pdf.toString("latin1");
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const start = raw.indexOf("stream\n", from);
    if (start < 0) return out;
    const end = raw.indexOf("\nendstream", start);
    from = end + 10;
    try {
      const s = inflateSync(
        Buffer.from(raw.slice(start + 7, end), "latin1"),
      ).toString("latin1");
      if (/ cm\n/.test(s) || / re\n/.test(s) || /\nBT\n/.test(s)) out.push(s);
    } catch {
      continue;
    }
  }
}

export function mediaBoxes(pdf: Buffer): number[][] {
  const raw = pdf.toString("latin1");
  return [...raw.matchAll(/\/MediaBox \[([^\]]*)\]/g)].map((m) =>
    m[1].trim().split(/\s+/).map(Number),
  );
}

function hexToText(arr: string): { text: string; hex: string } {
  const hexes = [...arr.matchAll(/<([0-9a-fA-F]*)>/g)].map((m) => m[1]);
  const hex = hexes.join("");
  let text = "";
  for (let i = 0; i < hex.length; i += 2)
    text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return { text, hex };
}

export function parsePage(stream: string, height: number): PageContent {
  const fills: DeviceRect[] = [];
  const texts: TextRun[] = [];
  const stack: { ctm: Matrix; white: boolean }[] = [];
  let ctm = IDENTITY;
  let white = false;
  let path: DeviceRect[] = [];
  let tm: Matrix = IDENTITY;
  let font = "";
  let size = 0;
  const operands: string[] = [];
  for (const tok of tokenize(stream)) {
    const isOperand = /^(-?[\d.]+|\/\S+|\[.*\]|<.*>|\(.*\))$/s.test(tok);
    if (isOperand) {
      operands.push(tok);
      continue;
    }
    const n = operands.map(Number);
    if (tok === "q") stack.push({ ctm, white });
    else if (tok === "Q") {
      const top = stack.pop();
      if (top) {
        ctm = top.ctm;
        white = top.white;
      }
    } else if (tok === "cm") ctm = mul(n as Matrix, ctm);
    else if (tok === "re") {
      const [x, y, w, h] = n;
      const a = apply(ctm, x, y);
      const b = apply(ctm, x + w, y + h);
      path.push({
        x0: Math.min(a[0], b[0]),
        x1: Math.max(a[0], b[0]),
        y0: Math.min(height - a[1], height - b[1]),
        y1: Math.max(height - a[1], height - b[1]),
        white: false,
      });
    } else if (tok === "f" || tok === "F" || tok === "f*") {
      for (const r of path) fills.push({ ...r, white });
      path = [];
    } else if (tok === "n" || tok === "S" || tok === "s") path = [];
    else if (tok === "g") white = n[0] === 1;
    else if (tok === "rg") white = n[0] === 1 && n[1] === 1 && n[2] === 1;
    else if (tok === "scn" || tok === "sc") {
      white = n.length > 0 && n.every((v) => v === 1);
    } else if (tok === "BT") tm = IDENTITY;
    else if (tok === "Tm") tm = n as Matrix;
    else if (tok === "Tf") {
      font = operands[0].slice(1);
      size = Number(operands[1]);
    } else if (tok === "TJ" || tok === "Tj") {
      const { text, hex } = hexToText(operands[0]);
      const m = mul(tm, ctm);
      const [x, y] = apply(m, 0, 0);
      texts.push({ x, baselineTop: height - y, size, font, text, hex });
    }
    operands.length = 0;
  }
  return { height, fills, texts };
}

export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rasterize(
  page: PageContent,
  crop: Crop,
  scale: number,
  pad: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  const core = [Math.ceil(crop.w * scale), Math.ceil(crop.h * scale)];
  const width = core[0] + 2 * pad;
  const height = core[1] + 2 * pad;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const r of page.fills) {
    const x0 = Math.round((r.x0 - crop.x) * scale) + pad;
    const x1 = Math.round((r.x1 - crop.x) * scale) + pad;
    const y0 = Math.round((r.y0 - crop.y) * scale) + pad;
    const y1 = Math.round((r.y1 - crop.y) * scale) + pad;
    const v = r.white ? 255 : 0;
    for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) {
        const i = (y * width + x) * 4;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
      }
    }
  }
  return { data, width, height };
}

export function decodeCrop(
  page: PageContent,
  crop: Crop,
  scale = 8,
): { text: string | null; padNeeded: boolean } {
  const bare = rasterize(page, crop, scale, 0);
  const a = jsQR(bare.data, bare.width, bare.height);
  if (a) return { text: a.data, padNeeded: false };
  const padded = rasterize(page, crop, scale, 4 * scale);
  const b = jsQR(padded.data, padded.width, padded.height);
  return { text: b?.data ?? null, padNeeded: true };
}
