import type { LabelSize } from "../../types/label.types.js";

export const MM_PT = 72 / 25.4;
export const DOT_MM = 25.4 / 203;
const DOT_PT = 72 / 203;

export const THERMAL_PAGE: [number, number] = [141.732, 70.866];
export const A4_PER_PAGE = 24;

const MIN_MODULE_MM = 0.6;
const MIN_MODULE_DOTS = 5;
const QUIET = 2;
const THERMAL_BOX_DOTS = 167;
const THERMAL_ORIGIN_DOTS = 16;
const A4_QR_MM = 26;
const A4_INSET_MM = 3.95;
const A4_CELL_W_MM = 63.5;
const A4_CELL_H_MM = 33.9;
const A4_COL_X_MM = [7.2, 73.24, 139.28];
const A4_TOP_MM = 15.1;

export interface Placement {
  x: number;
  y: number;
  modulePt: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface TextBox {
  x: number;
  y: number;
  width: number;
  bottom: number;
}

export function a4Slot(i: number): Point {
  const col = i % 3;
  const row = Math.floor(i / 3);
  return {
    x: A4_COL_X_MM[col] * MM_PT,
    y: (A4_TOP_MM + A4_CELL_H_MM * row) * MM_PT,
  };
}

export const A4_CELL_PT = {
  width: A4_CELL_W_MM * MM_PT,
  height: A4_CELL_H_MM * MM_PT,
};

function thermalPlacement(matrixSize: number): Placement | null {
  const total = matrixSize + 2 * QUIET;
  const moduleDots = Math.floor(THERMAL_BOX_DOTS / total);
  if (moduleDots < MIN_MODULE_DOTS) return null;
  const offset = Math.floor((THERMAL_BOX_DOTS - total * moduleDots) / 2);
  const originDots = THERMAL_ORIGIN_DOTS + offset + QUIET * moduleDots;
  return {
    x: originDots * DOT_PT,
    y: originDots * DOT_PT,
    modulePt: moduleDots * DOT_PT,
  };
}

function a4Placement(matrixSize: number, slot: number): Placement | null {
  const moduleMm = A4_QR_MM / (matrixSize + 2 * QUIET);
  if (moduleMm < MIN_MODULE_MM) return null;
  const cell = a4Slot(slot);
  const inset = (A4_INSET_MM + QUIET * moduleMm) * MM_PT;
  return {
    x: cell.x + inset,
    y: cell.y + inset,
    modulePt: moduleMm * MM_PT,
  };
}

export function qrPlacement(
  size: LabelSize,
  matrixSize: number,
  slot = 0,
): Placement | null {
  return size === "thermal"
    ? thermalPlacement(matrixSize)
    : a4Placement(matrixSize, slot);
}

export function textBox(size: LabelSize, slot = 0): TextBox {
  if (size === "thermal") {
    return {
      x: 24 * MM_PT,
      y: 2 * MM_PT,
      width: 24 * MM_PT,
      bottom: 23 * MM_PT,
    };
  }
  const cell = a4Slot(slot);
  return {
    x: cell.x + 31.45 * MM_PT,
    y: cell.y + A4_INSET_MM * MM_PT,
    width: 29.05 * MM_PT,
    bottom: cell.y + 29.95 * MM_PT,
  };
}
