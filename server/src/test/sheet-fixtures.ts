import * as XLSX from "xlsx";

export interface SpecialCell {
  r: number;
  c: number;
  v: number;
  z?: string;
  f?: string;
}

function sheetOf(aoa: unknown[][], cells: SpecialCell[]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (const { r, c, v, z, f } of cells) {
    const cell: XLSX.CellObject = { t: "n", v };
    if (z) cell.z = z;
    if (f) cell.f = f;
    ws[XLSX.utils.encode_cell({ r, c })] = cell;
    const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
    range.e.r = Math.max(range.e.r, r);
    range.e.c = Math.max(range.e.c, c);
    ws["!ref"] = XLSX.utils.encode_range(range);
  }
  return ws;
}

function write(
  aoa: unknown[][],
  bookType: XLSX.BookType,
  cells: SpecialCell[] = [],
): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetOf(aoa, cells), "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType }) as Buffer;
}

export function buildXlsx(aoa: unknown[][], cells: SpecialCell[] = []): Buffer {
  return write(aoa, "xlsx", cells);
}

export function buildXls(aoa: unknown[][]): Buffer {
  return write(aoa, "biff8");
}

export function buildCsv(aoa: unknown[][]): Buffer {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  return Buffer.from(XLSX.utils.sheet_to_csv(ws), "utf-8");
}

export function serialOf(y: number, m: number, d: number): number {
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5;
}

export function clockSerial(h: number, m: number, s: number): number {
  return (h * 3600 + m * 60 + s) / 86400;
}
