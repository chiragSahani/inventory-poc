import type {
  ColumnInfo,
  ExistingPartKey,
  ImportCounts,
  ImportResultDto,
  ImportRowDto,
  PartKeyRaw,
  PlannedRow,
  SupplierName,
  SupplierNameRaw,
} from "../types/part-import.types.js";
import type { PartDetailsSet, PartInsertDoc } from "../types/part.types.js";
import type { MoveInsertDoc } from "../types/stock-move.types.js";

export function normaliseSupplierName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function toExistingKey(raw: PartKeyRaw): ExistingPartKey {
  return {
    sku: raw._id,
    name: raw.name,
    partNo: raw.part_no ?? null,
    hasPrice: raw.price != null,
  };
}

export function toSupplierName(raw: SupplierNameRaw): SupplierName {
  return {
    id: raw._id.toString(),
    nameLc: normaliseSupplierName(raw.name),
  };
}

export function toRowDto(row: PlannedRow): ImportRowDto {
  const dto: ImportRowDto = {
    row: row.row,
    action: row.action,
    data: row.data,
    errors: row.errors,
    warnings: row.warnings,
  };
  if (row.sku !== undefined) dto.sku = row.sku;
  return dto;
}

function priceFields(
  row: PlannedRow,
  now: Date,
): Pick<PartInsertDoc, "price" | "price_source" | "price_at"> {
  if (!row.applyPrice || row.data.price === undefined) return {};
  return {
    price: row.data.price.toFixed(2),
    price_source: "Import",
    price_at: now,
  };
}

export function toInsertDoc(
  row: PlannedRow,
  sku: string,
  now: Date,
): PartInsertDoc {
  const { data } = row;
  return {
    _id: sku,
    name: data.name ?? "",
    part_no: data.partNo,
    category: data.category,
    machine: data.machine,
    rack: data.rack,
    lead_days: data.leadDays,
    min_stock: data.minStock,
    life_days: data.lifeDays,
    criticality: data.criticality,
    tracking: data.tracking,
    supplier_id: row.supplierId,
    ...priceFields(row, now),
  };
}

export function toDetailsSet(row: PlannedRow, now: Date): PartDetailsSet {
  const { data } = row;
  const set: PartDetailsSet = {
    category: data.category,
    machine: data.machine,
    rack: data.rack,
    supplier_id: row.supplierId,
    lead_days: data.leadDays,
    min_stock: data.minStock,
    life_days: data.lifeDays,
    criticality: data.criticality,
    tracking: data.tracking,
    ...priceFields(row, now),
  };
  return Object.fromEntries(
    Object.entries(set).filter(([, v]) => v !== undefined),
  ) as PartDetailsSet;
}

export function toOpeningMove(
  row: PlannedRow,
  sku: string,
  userId: string,
): MoveInsertDoc | null {
  const qty = row.data.qty ?? 0;
  if (qty <= 0) return null;
  return {
    sku,
    qty,
    type: "opening",
    ref: "Parts import",
    by_user: userId,
  };
}

export function toCounts(rows: ImportRowDto[]): ImportCounts {
  const count = (a: ImportRowDto["action"]): number =>
    rows.filter((r) => r.action === a).length;
  return {
    rows: rows.length,
    add: count("add"),
    update: count("update"),
    skip: count("skip"),
    error: count("error"),
    withWarnings: rows.filter((r) => r.warnings.length > 0).length,
  };
}

export function toImportResult(
  headerRow: number,
  columns: ColumnInfo[],
  sheetWarnings: string[],
  rows: ImportRowDto[],
  committed: boolean,
): ImportResultDto {
  const counts = toCounts(rows);
  const message = committed
    ? `Added ${counts.add} parts and updated ${counts.update}. ${counts.skip} rows skipped.`
    : `${counts.add} new, ${counts.update} to update, ${counts.skip} skipped, ${counts.error} with problems.`;
  return { headerRow, columns, sheetWarnings, rows, counts, message };
}
