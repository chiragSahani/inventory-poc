export type ImportField =
  | "name"
  | "partNo"
  | "qty"
  | "category"
  | "machine"
  | "rack"
  | "supplier"
  | "price"
  | "leadDays"
  | "minStock"
  | "lifeDays"
  | "criticality"
  | "tracking";

export type ImportAction = "add" | "update" | "skip" | "error";
export type SheetKind = "xlsx" | "xls" | "csv";

export interface ImportMapping {
  headerRow: number;
  fields: Partial<Record<ImportField, number>>;
}

export interface ColumnInfo {
  index: number;
  letter: string;
  header: string;
  field: ImportField | null;
  note?: string;
}

export interface ImportRowData {
  name?: string;
  partNo?: string;
  qty?: number;
  category?: string;
  machine?: string;
  rack?: string;
  supplier?: string;
  price?: number;
  leadDays?: number;
  minStock?: number;
  lifeDays?: number;
  criticality?: "Vital" | "Essential" | "Desirable";
  tracking?: "bulk" | "serial";
}

export interface ImportRowDto {
  row: number;
  action: ImportAction;
  sku?: string;
  data: ImportRowData;
  errors: string[];
  warnings: string[];
}

export interface PlannedRow extends ImportRowDto {
  supplierId?: string;
  applyPrice: boolean;
}

export interface ImportCounts {
  rows: number;
  add: number;
  update: number;
  skip: number;
  error: number;
  withWarnings: number;
}

export interface ImportResultDto {
  headerRow: number;
  columns: ColumnInfo[];
  sheetWarnings: string[];
  rows: ImportRowDto[];
  counts: ImportCounts;
  message: string;
}

export interface ExistingPartKey {
  sku: string;
  name: string;
  partNo: string | null;
  hasPrice: boolean;
}

export interface SupplierName {
  id: string;
  nameLc: string;
}

export interface SheetGrid {
  rows: unknown[][];
  warnings: string[];
}

export interface PartKeyRaw {
  _id: string;
  name: string;
  part_no?: string | null;
  price?: unknown;
}

export interface SupplierNameRaw {
  _id: { toString(): string };
  name: string;
  blacklisted?: boolean;
}

export interface PreviewImportInput {
  buffer: Buffer;
  kind: SheetKind;
  mapping?: ImportMapping;
}

export interface CommitImportInput {
  buffer: Buffer;
  kind: SheetKind;
  mapping: ImportMapping;
  userId: string;
}
