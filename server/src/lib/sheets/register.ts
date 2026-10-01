import type {
  RegisterDateColumn,
  RegisterLayout,
  RegisterMove,
  RegisterRow,
  YMD,
} from "../../types/register-import.types.js";
import { AppError } from "../../util/app-error.js";
import { formatPartCode } from "../../mappers/part.mapper.js";
import { cleanText, displayCell, letterOf } from "./cell-parse.js";
import { findHeaderRow, normHeader } from "./parts-columns.js";

const DATE_SERIAL_MIN = 36526;
const DATE_SERIAL_MAX = 73051;
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);

function validYmd(y: number, m: number, d: number): YMD | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  const ok =
    t.getUTCFullYear() === y &&
    t.getUTCMonth() === m - 1 &&
    t.getUTCDate() === d;
  return ok ? { y, m, d } : null;
}

function fromDotted(s: string): YMD | null {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(s.trim());
  if (!match) return null;
  const yy = Number(match[3]);
  const y = match[3].length === 2 ? 2000 + yy : yy;
  return validYmd(y, Number(match[2]), Number(match[1]));
}

function fromClockSerial(n: number): YMD | null {
  const t = Math.round(n * 86400);
  const d = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return validYmd(2000 + (t % 60), m, d);
}

function fromDateSerial(n: number): YMD | null {
  const t = new Date(EXCEL_EPOCH_MS + Math.floor(n) * 864e5);
  return validYmd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function parseRegisterDate(v: unknown): YMD | null {
  if (typeof v === "string") return fromDotted(v);
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  if (v > 0 && v < 2) return fromClockSerial(v);
  if (v >= DATE_SERIAL_MIN && v < DATE_SERIAL_MAX) return fromDateSerial(v);
  return null;
}

export function toUtc(ymd: YMD, hour: number): Date {
  return new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, hour));
}

const formatError = (message: string): AppError =>
  new AppError("REGISTER_FORMAT", 400, message);

function findCol(
  headers: unknown[],
  test: (h: string) => boolean,
): number | null {
  const idx = headers.findIndex((cell) => test(normHeader(cell)));
  return idx < 0 ? null : idx;
}

function requireCol(
  headers: unknown[],
  label: string,
  test: (h: string) => boolean,
): number {
  const idx = findCol(headers, test);
  if (idx === null) throw formatError(`Column "${label}" was not found.`);
  return idx;
}

function columnHasValues(
  rows: unknown[][],
  from: number,
  col: number,
): boolean {
  return rows.slice(from).some((r) => cleanText(r[col]) !== null);
}

function dateColumns(
  rows: unknown[][],
  headerRow: number,
  from: number,
  to: number,
): RegisterDateColumn[] {
  const headers = rows[headerRow - 1];
  const out: RegisterDateColumn[] = [];
  for (let index = from; index < to; index++) {
    const raw = headers[index];
    const blank = cleanText(raw) === null;
    if (blank && !columnHasValues(rows, headerRow, index)) continue;
    const ymd = parseRegisterDate(raw);
    if (!ymd)
      throw formatError(
        `Column ${letterOf(index)} has a date title that can't be read: "${displayCell(raw)}".`,
      );
    out.push({ index, letter: letterOf(index), header: displayCell(raw), ymd });
  }
  return out;
}

function ascendingWarning(cols: RegisterDateColumn[]): string[] {
  const keys = cols.map((c) => c.ymd.y * 10000 + c.ymd.m * 100 + c.ymd.d);
  const sorted = keys.every((k, i) => i === 0 || k >= keys[i - 1]);
  return sorted
    ? []
    : ["Date columns are not in date order. Opening is dated from the first."];
}

export function parseRegisterLayout(rows: unknown[][]): RegisterLayout {
  const headerRow = findHeaderRow(rows);
  if (headerRow === null)
    throw formatError("Couldn't find the column titles in the first 10 rows.");
  const headers = rows[headerRow - 1];
  const srCol = requireCol(
    headers,
    "Sr.No",
    (h) => h.startsWith("sr") || h === "sno" || h === "slno",
  );
  const nameCol = requireCol(headers, "Name", (h) => h.includes("name"));
  const partNoCol = findCol(
    headers,
    (h) => h.includes("part") && (h.includes("no") || h.includes("number")),
  );
  const qtyCol = requireCol(
    headers,
    "Quantity",
    (h) => h.includes("quantity") || h.includes("qty"),
  );
  const finalCol = requireCol(headers, "Final", (h) => h.startsWith("final"));
  const dateCols = dateColumns(rows, headerRow, qtyCol + 1, finalCol);
  const warnings = ascendingWarning(dateCols);
  return {
    headerRow,
    srCol,
    nameCol,
    partNoCol,
    qtyCol,
    finalCol,
    dateCols,
    warnings,
  };
}

function wholeCell(v: unknown, allowNegative: boolean): number | null | "bad" {
  if (typeof v === "number") {
    return Number.isInteger(v) && (allowNegative || v >= 0) ? v : "bad";
  }
  const text = cleanText(v);
  if (text === null || text === "-") return null;
  const re = allowNegative ? /^-?\d+$/ : /^\d+$/;
  return re.test(text) ? Number(text) : "bad";
}

function parseMoves(
  row: unknown[],
  layout: RegisterLayout,
  errors: string[],
): RegisterMove[] {
  const moves: RegisterMove[] = [];
  for (const col of layout.dateCols) {
    const cell = wholeCell(row[col.index], true);
    if (cell === "bad") {
      errors.push(`Column ${col.letter} must be a whole number, "-" or blank.`);
      continue;
    }
    if (cell)
      moves.push({
        qty: cell,
        at: new Date(Date.UTC(col.ymd.y, col.ymd.m - 1, col.ymd.d, 12)),
      });
  }
  return moves;
}

function parseFinal(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const text = cleanText(v);
  if (text === null || !/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

function srNumber(v: unknown): number | null {
  const n = wholeCell(v, false);
  return typeof n === "number" && n > 0 ? n : null;
}

function parseOne(
  row: unknown[],
  rowNumber: number,
  layout: RegisterLayout,
  seen: Set<number>,
): RegisterRow {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sr = srNumber(row[layout.srCol]);
  if (sr === null) errors.push("Sr.No must be a whole number above 0.");
  else if (seen.has(sr)) errors.push(`Sr.No ${sr} is repeated.`);
  else seen.add(sr);
  const name = cleanText(row[layout.nameCol]) ?? "";
  if (name === "") errors.push("Name is empty.");
  const qty = wholeCell(row[layout.qtyCol], false);
  if (qty === "bad") errors.push("Quantity must be a whole number, 0 or more.");
  const opening = typeof qty === "number" ? qty : 0;
  const moves = parseMoves(row, layout, errors);
  const finalValue = parseFinal(row[layout.finalCol]);
  const computed = opening + moves.reduce((s, m) => s + m.qty, 0);
  if (finalValue === null) warnings.push("No final value to check.");
  if (computed < 0) warnings.push(`Stock works out below 0 (${computed}).`);
  const partNo =
    layout.partNoCol === null ? null : cleanText(row[layout.partNoCol]);
  const parsed: RegisterRow = {
    row: rowNumber,
    sr,
    sku: sr === null ? "" : formatPartCode(sr),
    name,
    opening,
    moves,
    finalValue,
    computed,
    errors,
    warnings,
  };
  if (partNo !== null) parsed.partNo = partNo;
  return parsed;
}

export function parseRegisterRows(
  rows: unknown[][],
  layout: RegisterLayout,
): RegisterRow[] {
  const seen = new Set<number>();
  const out: RegisterRow[] = [];
  for (let i = layout.headerRow; i < rows.length; i++) {
    const row = rows[i];
    const blank =
      cleanText(row[layout.srCol]) === null &&
      cleanText(row[layout.nameCol]) === null;
    if (!blank) out.push(parseOne(row, i + 1, layout, seen));
  }
  return out;
}

export function openingAt(layout: RegisterLayout): Date | undefined {
  const first = layout.dateCols[0];
  return first ? toUtc(first.ymd, 0) : undefined;
}
