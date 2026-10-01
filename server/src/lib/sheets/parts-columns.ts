import type {
  ColumnInfo,
  ImportField,
  ImportMapping,
} from "../../types/part-import.types.js";
import { displayCell, letterOf } from "./cell-parse.js";

const FIELD_LABELS: Record<ImportField, string> = {
  name: "Name",
  partNo: "Part number",
  qty: "Quantity",
  category: "Category",
  machine: "Machine",
  rack: "Rack",
  supplier: "Supplier",
  price: "Price",
  leadDays: "Lead days",
  minStock: "Min stock",
  lifeDays: "Life days",
  criticality: "Criticality",
  tracking: "Tracking",
};

export const IMPORT_FIELDS = Object.keys(FIELD_LABELS) as ImportField[];

export function fieldLabel(field: ImportField): string {
  return FIELD_LABELS[field];
}

export function normHeader(v: unknown): string {
  return displayCell(v)
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

export function findHeaderRow(rows: unknown[][]): number | null {
  const limit = Math.min(rows.length, 10);
  for (let i = 0; i < limit; i++) {
    if (rows[i].some((cell) => normHeader(cell).includes("name"))) return i + 1;
  }
  return null;
}

const has = (h: string, ...parts: string[]): boolean =>
  parts.some((p) => h.includes(p));

function isSkipped(h: string): boolean {
  if (h.startsWith("sr") || h === "sno" || h === "slno") return true;
  return h.includes("serial") && !h.includes("track");
}

function isName(h: string): boolean {
  if (has(h, "name", "description")) return true;
  const item = h.includes("item");
  return item && !/(no|number|code)$/.test(h);
}

type Rule = [ImportField, (h: string) => boolean];

const RULES: Rule[] = [
  ["partNo", (h) => h.includes("part") && has(h, "no", "number")],
  ["minStock", (h) => h.includes("min")],
  ["leadDays", (h) => h.includes("lead")],
  ["lifeDays", (h) => h.includes("life")],
  ["criticality", (h) => h.includes("critical") || h === "ved"],
  ["tracking", (h) => h.includes("track")],
  ["supplier", (h) => has(h, "supplier", "vendor")],
  ["category", (h) => h.includes("categor")],
  ["machine", (h) => has(h, "usedon", "machine")],
  ["rack", (h) => has(h, "rack", "bin", "location")],
  ["price", (h) => has(h, "price", "rate", "cost")],
  ["qty", (h) => has(h, "quantity", "qty", "openingqty", "stock")],
  ["name", isName],
];

function detectField(h: string): ImportField | null {
  if (h === "" || isSkipped(h)) return null;
  const rule = RULES.find(([, test]) => test(h));
  return rule ? rule[0] : null;
}

export function detectColumns(headers: unknown[]): ColumnInfo[] {
  const taken = new Set<ImportField>();
  return headers.map((cell, index) => {
    const info: ColumnInfo = {
      index,
      letter: letterOf(index),
      header: displayCell(cell),
      field: null,
    };
    const field = detectField(normHeader(cell));
    if (field === null) return info;
    if (taken.has(field)) {
      info.note = `Also looks like ${FIELD_LABELS[field]}; ignored.`;
      return info;
    }
    taken.add(field);
    info.field = field;
    return info;
  });
}

export function applyMapping(
  headers: unknown[],
  mapping: ImportMapping,
): ColumnInfo[] {
  const byIndex = new Map<number, ImportField>();
  for (const field of IMPORT_FIELDS) {
    const index = mapping.fields[field];
    if (index !== undefined) byIndex.set(index, field);
  }
  return headers.map((cell, index) => ({
    index,
    letter: letterOf(index),
    header: displayCell(cell),
    field: byIndex.get(index) ?? null,
  }));
}

export function fieldsOf(
  columns: ColumnInfo[],
): Partial<Record<ImportField, number>> {
  const fields: Partial<Record<ImportField, number>> = {};
  for (const col of columns) {
    if (col.field !== null) fields[col.field] = col.index;
  }
  return fields;
}
