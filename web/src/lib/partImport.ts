import { sendForm } from "./http";

export const IMPORT_FIELDS = [
  { key: "name", label: "Part name" },
  { key: "partNo", label: "Part number" },
  { key: "qty", label: "Opening stock" },
  { key: "category", label: "Category" },
  { key: "machine", label: "Machine" },
  { key: "rack", label: "Rack" },
  { key: "supplier", label: "Supplier" },
  { key: "price", label: "Price" },
  { key: "leadDays", label: "Lead time (days)" },
  { key: "minStock", label: "Minimum stock" },
  { key: "lifeDays", label: "Expected life (days)" },
  { key: "criticality", label: "Criticality" },
  { key: "tracking", label: "Tracking" },
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number]["key"];
export type Columns = Record<ImportField, string | null>;
export type ImportAction = "add" | "update" | "skip" | "error";

export interface ImportRow {
  row: number;
  data: { name?: string; partNo?: string; qty?: number };
  errors: string[];
  warnings: string[];
  action: ImportAction;
}

export interface ImportPreview {
  columns: Columns;
  rows: ImportRow[];
  counts: Record<ImportAction, number>;
}

export interface ImportResult {
  created: number;
  updated: number;
  skipped: number;
}

export function previewImport(file: File, mapping: Columns | null): Promise<ImportPreview> {
  return sendForm<ImportPreview>("/api/parts/import?mode=preview", form(file, mapping));
}

export function commitImport(file: File, mapping: Columns): Promise<ImportResult> {
  return sendForm<ImportResult>("/api/parts/import?mode=commit", form(file, mapping));
}

function form(file: File, mapping: Columns | null): FormData {
  const data = new FormData();
  data.append("file", file);
  if (mapping) data.append("mapping", JSON.stringify(mapping));
  return data;
}

// SheetJS is large, so it loads only when a file is read or the template is built.
// The header row is the first of rows 1 to 10 with a cell containing "name", like the server.
export async function readHeaders(file: File): Promise<string[]> {
  try {
    const XLSX = await import("xlsx");
    const isCsv = file.name.toLowerCase().endsWith(".csv");
    const book = isCsv
      ? XLSX.read(await file.text(), { type: "string", sheetRows: 10 })
      : XLSX.read(await file.arrayBuffer(), { type: "array", sheetRows: 10 });
    const sheet = book.Sheets[book.SheetNames[0] ?? ""];
    if (!sheet) return [];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, blankrows: false });
    const cells = (r: unknown[]): string[] => r.map((c) => String(c ?? "").trim()).filter(Boolean);
    const header = rows.find((r) => cells(r).some((c) => c.toLowerCase().includes("name"))) ?? rows[0];
    return header ? [...new Set(cells(header))] : [];
  } catch {
    return [];
  }
}

const EXAMPLE = [
  "Ball bearing 6205",
  "BRG-6205",
  12,
  "Bearings",
  "Line 3 press",
  "R2-B4",
  "Ludhiana Machine Spares",
  185,
  7,
  4,
  365,
  "Vital",
  "bulk",
];
const HOW_TO = [
  ["How to fill this sheet"],
  [""],
  ["Part name", "Required. One row for each part."],
  ["Part number", "The maker's number. Helps us spot a part that is already in the list."],
  ["Opening stock", "How many you have now. A whole number. Leave empty for 0."],
  ["Category, Machine, Rack", "Free text. Rack is where it sits on the shelf."],
  ["Supplier", "Must match a supplier already added under Suppliers."],
  ["Price", "Per piece, in rupees. Leave empty if you don't know."],
  ["Lead time (days)", "How long a new order takes to arrive."],
  ["Minimum stock", "Order again when stock falls to this number."],
  ["Expected life (days)", "How long one piece usually lasts."],
  ["Criticality", "Vital, Essential or Desirable."],
  ["Tracking", "bulk = one QR on the bin. serial = a QR on every piece."],
  [""],
  ["Delete the example row before you upload."],
];

export async function downloadTemplate(): Promise<void> {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet([IMPORT_FIELDS.map((f) => f.label), EXAMPLE]);
  sheet["!cols"] = IMPORT_FIELDS.map(() => ({ wch: 22 }));
  const help = XLSX.utils.aoa_to_sheet(HOW_TO);
  help["!cols"] = [{ wch: 26 }, { wch: 80 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Parts");
  XLSX.utils.book_append_sheet(book, help, "How to fill");
  XLSX.writeFile(book, "parts-template.xlsx");
}
