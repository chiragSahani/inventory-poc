import { sendJson } from "./http";
import { importFields, columnLetter, type FieldKey, type Mapping } from "./partColumns";

export type Cell = string | number | null;
export interface SheetRow {
  row: number;
  cells: Cell[];
}

export interface ParsedSheet {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: SheetRow[];
}

export interface Problem {
  row: number;
  field: FieldKey;
  message: string;
  fix: string;
}

export interface Validation {
  ready: number;
  existing: number;
  problems: Problem[];
}

export type OnExisting = "update" | "skip";

export interface ImportTotals {
  added: number;
  updated: number;
  skipped: number;
  newPartIds: string[];
}

export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 5000;
export const CHUNK = 500;
// A second example row, so the template shows both kinds: a small part counted by hand, a big part with a label on each piece.
const BIG_EXAMPLE: Partial<Record<FieldKey, string>> = { name: "Gearbox 5 hp", partNo: "GB-5HP", department: "Printing", qty: "2", code: "", tracking: "Big", vendors: "Porwal Tech Corp" };

export const TEMPLATE_NAME = "accretion-parts-template.xlsx";

export class SheetError extends Error {}

/** An import that stopped part way: `saved` rows are already in the app. */
export class ImportStopped extends Error {
  readonly saved: number;
  constructor(message: string, saved: number) {
    super(message);
    this.saved = saved;
  }
}
export const UNREADABLE = "We couldn't read this file. Save it as .xlsx and try again.";

const KINDS = [".xlsx", ".xls", ".csv"];
const MAX_COLUMNS = 50;

export const isSheetFile = (name: string): boolean => KINDS.some((k) => name.toLowerCase().endsWith(k));

const MAX_TEXT = 250;

function toCell(value: unknown): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, MAX_TEXT);
}

const isBlank = (cells: Cell[]): boolean => cells.every((c) => c === null || String(c).trim() === "");

// The header is the first of the first 10 rows that has a cell like "name", "part" or "item". -1 when none does.
export function findHeader(grid: Cell[][]): number {
  const limit = Math.min(grid.length, 10);
  for (let i = 0; i < limit; i++) {
    if (grid[i].some((c) => /name|part|item|description/i.test(String(c ?? "")))) return i;
  }
  return -1;
}

/** Reads the file in the browser with SheetJS, so nothing is uploaded before the person confirms. */
export async function parseSheet(file: File): Promise<ParsedSheet> {
  if (!isSheetFile(file.name)) throw new SheetError(UNREADABLE);
  if (file.size > MAX_BYTES)
    throw new SheetError("This file is bigger than 10 MB. Split it into smaller files.");
  try {
    const XLSX = await import("xlsx");
    const csv = file.name.toLowerCase().endsWith(".csv");
    const book = csv
      ? XLSX.read(await file.text(), { type: "string" })
      : XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const sheetName = book.SheetNames[0] ?? "";
    const sheet = book.Sheets[sheetName];
    if (!sheet?.["!ref"]) throw new SheetError(UNREADABLE);
    const end = XLSX.utils.decode_range(sheet["!ref"]).e;
    // Always count from A1, so a row or column number here is the one the person sees in Excel.
    const grid = XLSX.utils
      .sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: null,
        blankrows: true,
        range: { s: { r: 0, c: 0 }, e: end },
      })
      .map((r) => r.slice(0, MAX_COLUMNS).map(toCell));
    const found = findHeader(grid);
    const head = Math.max(0, found);
    const headers = (grid[head] ?? []).map((c) => String(c ?? "").trim());
    const rows = grid
      .slice(head + 1)
      .map((cells, i) => ({ row: head + i + 2, cells }))
      .filter((r) => !isBlank(r.cells));
    if (headers.every((h) => h === "")) throw new SheetError(UNREADABLE);
    // Nothing that looks like column titles and nothing under them: this is not a parts sheet at all.
    if (found === -1 && rows.length === 0) throw new SheetError(UNREADABLE);
    if (rows.length === 0)
      throw new SheetError("We couldn't find any parts in this file. Check that it has a row for each part.");
    if (rows.length > MAX_ROWS)
      throw new SheetError("This sheet has more than 5,000 rows. Split it into smaller files.");
    return { fileName: file.name, sheetName, headers, rows };
  } catch (err) {
    if (err instanceof SheetError) throw err;
    throw new SheetError(UNREADABLE);
  }
}

function fieldsOf(mapping: Mapping): Partial<Record<FieldKey, number>> {
  const fields: Partial<Record<FieldKey, number>> = {};
  for (const { key } of importFields()) {
    const index = mapping[key];
    if (index !== null) fields[key] = index;
  }
  return fields;
}

export const validateRows = (rows: SheetRow[], mapping: Mapping): Promise<Validation> =>
  sendJson<Validation>("/api/parts/import/validate", "POST", {
    rows,
    mapping: { fields: fieldsOf(mapping) },
  });

export const withoutProblems = (rows: SheetRow[], problems: Problem[]): SheetRow[] => {
  const bad = new Set(problems.map((p) => p.row));
  return rows.filter((r) => !bad.has(r.row));
};

/** Parts the Import button will touch: the new ones, plus the existing ones when they are updated. */
export const importCount = (v: Validation, onExisting: OnExisting): number =>
  v.ready + (onExisting === "update" ? v.existing : 0);

/**
 * Sends the rows in chunks of 500, one transaction each, so a large sheet shows progress and the page stays usable.
 * Each chunk has its own Idempotency-Key, so a retry after a dropped connection does nothing twice.
 */
export async function runImport(
  rows: SheetRow[],
  mapping: Mapping,
  onExisting: OnExisting,
  onProgress: (done: number, total: number) => void,
): Promise<ImportTotals> {
  const run = crypto.randomUUID();
  const totals: ImportTotals = { added: 0, updated: 0, skipped: 0, newPartIds: [] };
  onProgress(0, rows.length);
  let start = 0;
  try {
    for (; start < rows.length; start += CHUNK) {
      const chunk = rows.slice(start, start + CHUNK);
      const result = await sendJson<ImportTotals>(
        "/api/parts/import",
        "POST",
        { rows: chunk, mapping: { fields: fieldsOf(mapping) }, onExisting },
        { "Idempotency-Key": `import-${run}-${start / CHUNK}` },
      );
      totals.added += result.added;
      totals.updated += result.updated;
      totals.skipped += result.skipped;
      totals.newPartIds.push(...result.newPartIds);
      onProgress(Math.min(start + CHUNK, rows.length), rows.length);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  } catch (err) {
    throw new ImportStopped(err instanceof Error ? err.message : "The import stopped.", start);
  }
  return totals;
}

// SheetJS is large, so it loads only when a file is read or a download is built.
export async function downloadProblemRows(sheet: ParsedSheet, problems: Problem[]): Promise<void> {
  const XLSX = await import("xlsx");
  const byRow = new Map<number, Problem[]>();
  for (const p of problems) byRow.set(p.row, [...(byRow.get(p.row) ?? []), p]);
  const rows = sheet.rows
    .filter((r) => byRow.has(r.row))
    .map((r) => [
      ...r.cells,
      (byRow.get(r.row) ?? []).map((p) => p.message).join(" "),
      (byRow.get(r.row) ?? []).map((p) => p.fix).join(" "),
    ]);
  const out = XLSX.utils.aoa_to_sheet([[...sheet.headers, "Problem", "How to fix"], ...rows]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, out, "Rows to fix");
  XLSX.writeFile(book, "parts-to-fix.xlsx");
}

export async function templateBook(): Promise<import("xlsx").WorkBook> {
  const XLSX = await import("xlsx");
  const fields = importFields();
  const sheet = XLSX.utils.aoa_to_sheet([fields.map((f) => f.label), fields.map((f) => f.example), fields.map((f) => BIG_EXAMPLE[f.key] ?? f.example)]);
  sheet["!cols"] = fields.map(() => ({ wch: 22 }));
  const help = XLSX.utils.aoa_to_sheet([
    ["Column", "Rule", "Example"],
    ...fields.map((f, i) => [`${columnLetter(i)}: ${f.label}`, f.rule, f.example]),
    [],
    ["Delete the two example rows before you upload."],
  ]);
  help["!cols"] = [{ wch: 26 }, { wch: 36 }, { wch: 22 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Parts");
  XLSX.utils.book_append_sheet(book, help, "What each column needs");
  return book;
}

export async function downloadTemplate(): Promise<void> {
  const XLSX = await import("xlsx");
  XLSX.writeFile(await templateBook(), TEMPLATE_NAME);
}
