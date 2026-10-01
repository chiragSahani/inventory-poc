import * as XLSX from "xlsx";
import * as cptable from "xlsx/dist/cpexcel.full.mjs";

import type { SheetGrid, SheetKind } from "../../types/part-import.types.js";
import { AppError } from "../../util/app-error.js";

XLSX.set_cptable(cptable);

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const MAX_COLUMNS = 50;
const SHEET_ROWS = 5011;
const EXTENSIONS: Record<string, SheetKind> = {
  ".xlsx": "xlsx",
  ".xls": "xls",
  ".csv": "csv",
};

const unsupported = (): AppError =>
  new AppError(
    "UNSUPPORTED_FILE",
    400,
    "Upload an Excel (.xlsx, .xls) or CSV file.",
  );

const unreadable = (): AppError =>
  new AppError(
    "FILE_UNREADABLE",
    400,
    "We couldn't read this file. Save it again as .xlsx or .csv and try again.",
  );

function startsWith(buf: Buffer, magic: number[]): boolean {
  return magic.every((byte, i) => buf[i] === byte);
}

function decodeCsv(buf: Buffer): string | null {
  if (buf.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return null;
  }
}

export function detectKind(buf: Buffer): SheetKind | null {
  if (buf.length === 0) return null;
  if (startsWith(buf, ZIP_MAGIC)) return "xlsx";
  if (startsWith(buf, OLE_MAGIC)) return "xls";
  return decodeCsv(buf) === null ? null : "csv";
}

export function sniffFile(buf: Buffer, filename: string): SheetKind {
  const dot = filename.lastIndexOf(".");
  const ext = dot < 0 ? "" : filename.slice(dot).toLowerCase();
  const wanted = EXTENSIONS[ext];
  if (!wanted || detectKind(buf) !== wanted) throw unsupported();
  return wanted;
}

function parseWorkbook(buf: Buffer, kind: SheetKind): XLSX.WorkBook {
  if (kind === "csv") {
    const text = (decodeCsv(buf) ?? "").replace(/^\uFEFF/, "");
    return XLSX.read(text, {
      type: "string",
      raw: true,
      dense: true,
      sheetRows: SHEET_ROWS,
    });
  }
  return XLSX.read(buf, {
    type: "buffer",
    dense: true,
    sheets: 0,
    sheetRows: SHEET_ROWS,
    cellFormula: false,
    cellHTML: false,
    cellText: false,
    cellStyles: false,
    cellNF: false,
    cellDates: false,
    bookVBA: false,
    bookFiles: false,
    bookDeps: false,
    sheetStubs: false,
  });
}

function toGrid(ws: XLSX.WorkSheet): SheetGrid {
  const ref = ws["!ref"];
  if (!ref) return { rows: [], warnings: [] };
  const full = XLSX.utils.decode_range(ref);
  const warnings: string[] = [];
  const lastCol = Math.min(full.e.c, MAX_COLUMNS - 1);
  if (full.e.c > lastCol)
    warnings.push(
      `Only the first ${MAX_COLUMNS} columns are read. The rest are ignored.`,
    );
  const range = { s: { r: 0, c: 0 }, e: { r: full.e.r, c: lastCol } };
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
    range,
  });
  return { rows, warnings };
}

export function readSheet(buf: Buffer, kind: SheetKind): SheetGrid {
  try {
    const wb = parseWorkbook(buf, kind);
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) throw unreadable();
    return toGrid(ws);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw unreadable();
  }
}
