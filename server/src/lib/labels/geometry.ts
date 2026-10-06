import type { LabelSize } from "../../types/label.types.js";

export const MM_PT = 72 / 25.4;
export const DOT_MM = 25.4 / 203;
const DOT_PT = 72 / 203;

export const THERMAL_PAGE: [number, number] = [141.732, 70.866];
export const A4_PER_PAGE = 24;

// The smallest module a laser or inkjet prints cleanly, and the most height a QR code may take in a cell.
const A4_MODULE_MM = 0.65;
const A4_QR_MAX_MM = 27;
const MIN_MODULE_DOTS = 5;
const QUIET = 2;
// A label is the QR code on top, centred, and the part name under it. All sizes in dots (203 dpi) or mm.
const THERMAL_W_DOTS = Math.floor(50 / DOT_MM);
const THERMAL_BOX_DOTS = 167;
const THERMAL_TOP_DOTS = 8;
const THERMAL_TEXT_TOP_MM = 17;
const A4_TOP_MM_IN_CELL = 2;
const A4_TEXT_TOP_MM = 17;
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
  // Always the smallest module a thermal head prints cleanly, so the QR code is as short as it can be and the name has room under it.
  const moduleDots = MIN_MODULE_DOTS;
  if (total * moduleDots > THERMAL_BOX_DOTS) return null;
  const xDots = Math.floor((THERMAL_W_DOTS - matrixSize * moduleDots) / 2);
  const yDots = THERMAL_TOP_DOTS + QUIET * moduleDots;
  return {
    x: xDots * DOT_PT,
    y: yDots * DOT_PT,
    modulePt: moduleDots * DOT_PT,
  };
}

function a4Placement(matrixSize: number, slot: number): Placement | null {
  const moduleMm = A4_MODULE_MM;
  if ((matrixSize + 2 * QUIET) * moduleMm > A4_QR_MAX_MM) return null;
  const cell = a4Slot(slot);
  return {
    x: cell.x + ((A4_CELL_W_MM - matrixSize * moduleMm) / 2) * MM_PT,
    y: cell.y + (A4_TOP_MM_IN_CELL + QUIET * moduleMm) * MM_PT,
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
      x: 2 * MM_PT,
      y: THERMAL_TEXT_TOP_MM * MM_PT,
      width: 46 * MM_PT,
      bottom: 24 * MM_PT,
    };
  }
  const cell = a4Slot(slot);
  return {
    x: cell.x + 2 * MM_PT,
    y: cell.y + A4_TEXT_TOP_MM * MM_PT,
    width: (A4_CELL_W_MM - 4) * MM_PT,
    bottom: cell.y + 33 * MM_PT,
  };
}
