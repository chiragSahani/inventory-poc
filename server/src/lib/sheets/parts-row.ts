import type {
  ImportField,
  ImportRowData,
} from "../../types/part-import.types.js";
import {
  cleanText,
  displayCell,
  normKey,
  parseAmount,
  parseCriticality,
  parseTracking,
  parseWhole,
  type Parsed,
} from "./cell-parse.js";
import { fieldLabel } from "./parts-columns.js";

export type FieldMap = Partial<Record<ImportField, number>>;

export interface ParsedRow {
  data: ImportRowData;
  errors: string[];
  warnings: string[];
}

type WholeField = "leadDays" | "minStock" | "lifeDays";

const MAX_TEXT = 200;
const MAX_QTY = 1_000_000;
const WHOLE_FIELDS: [WholeField, number][] = [
  ["leadDays", 365],
  ["minStock", 1_000_000],
  ["lifeDays", 100_000],
];

function cellOf(row: unknown[], fields: FieldMap, f: ImportField): unknown {
  const index = fields[f];
  return index === undefined ? null : row[index];
}

export function isBlankRow(row: unknown[], fields: FieldMap): boolean {
  return Object.values(fields).every((i) => cleanText(row[i]) === null);
}

function textOf(
  row: unknown[],
  fields: FieldMap,
  f: ImportField,
  errors: string[],
): string | undefined {
  const t = cleanText(cellOf(row, fields, f));
  if (t === null) return undefined;
  if (t.length <= MAX_TEXT) return t;
  errors.push(`${fieldLabel(f)} is longer than ${MAX_TEXT} characters.`);
  return undefined;
}

function parseName(
  row: unknown[],
  fields: FieldMap,
  errors: string[],
): string | undefined {
  const name = textOf(row, fields, "name", errors);
  if (name === undefined || normKey(name) === "") {
    if (errors.length === 0) errors.push("Name is empty.");
    return undefined;
  }
  return name;
}

function parseQty(
  row: unknown[],
  fields: FieldMap,
  data: ImportRowData,
  errors: string[],
): void {
  const raw = cellOf(row, fields, "qty");
  const qty = parseWhole(raw, MAX_QTY);
  if (qty.kind === "ok") data.qty = qty.value;
  if (qty.kind === "bad")
    errors.push(
      `Quantity "${displayCell(raw)}" must be a whole number from 0 to 1,000,000.`,
    );
}

function parsePrice(
  row: unknown[],
  fields: FieldMap,
  data: ImportRowData,
  parsed: ParsedRow,
): void {
  const raw = cellOf(row, fields, "price");
  const price = parseAmount(raw);
  if (price.kind === "blank") return;
  if (price.kind === "bad") {
    parsed.errors.push(`Price "${displayCell(raw)}" must be a number.`);
    return;
  }
  const rounded = Number(price.value.toFixed(2));
  if (rounded === 0) {
    parsed.warnings.push("Price 0 ignored.");
    return;
  }
  if (rounded !== price.value)
    parsed.warnings.push(`Price rounded to ${rounded.toFixed(2)}.`);
  data.price = rounded;
}

function parseWholeFields(
  row: unknown[],
  fields: FieldMap,
  data: ImportRowData,
  warnings: string[],
): void {
  for (const [field, max] of WHOLE_FIELDS) {
    const raw = cellOf(row, fields, field);
    const parsed = parseWhole(raw, max);
    if (parsed.kind === "ok") data[field] = parsed.value;
    if (parsed.kind === "bad")
      warnings.push(
        `${fieldLabel(field)} "${displayCell(raw)}" must be a whole number. Left blank.`,
      );
  }
}

function applyEnum<T>(
  parsed: Parsed<T>,
  field: ImportField,
  raw: unknown,
  warnings: string[],
): T | undefined {
  if (parsed.kind === "ok") return parsed.value;
  if (parsed.kind === "bad")
    warnings.push(
      `${fieldLabel(field)} "${displayCell(raw)}" is not recognised. Ignored.`,
    );
  return undefined;
}

function parseEnums(
  row: unknown[],
  fields: FieldMap,
  data: ImportRowData,
  warnings: string[],
): void {
  const crit = cellOf(row, fields, "criticality");
  const track = cellOf(row, fields, "tracking");
  const criticality = applyEnum(
    parseCriticality(crit),
    "criticality",
    crit,
    warnings,
  );
  const tracking = applyEnum(parseTracking(track), "tracking", track, warnings);
  if (criticality) data.criticality = criticality;
  if (tracking) data.tracking = tracking;
}

export function parseRow(row: unknown[], fields: FieldMap): ParsedRow {
  const parsed: ParsedRow = { data: {}, errors: [], warnings: [] };
  const { data, errors, warnings } = parsed;
  const name = parseName(row, fields, errors);
  if (name !== undefined) data.name = name;
  const texts = ["partNo", "category", "machine", "rack", "supplier"] as const;
  for (const f of texts) {
    const value = textOf(row, fields, f, errors);
    if (value !== undefined) data[f] = value;
  }
  parseQty(row, fields, data, errors);
  parsePrice(row, fields, data, parsed);
  parseWholeFields(row, fields, data, warnings);
  parseEnums(row, fields, data, warnings);
  return parsed;
}
