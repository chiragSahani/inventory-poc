import type { Department } from "../lib/departments.js";

export type BulkField =
  "name" | "code" | "partNo" | "category" | "department" | "rack" | "qty" | "minStock" | "tracking" | "vendors" | "price";
export type OnExisting = "update" | "skip";
export type Cell = string | number | null;

/** `row` is the row number in the person's sheet, so a problem can point at it. */
export interface BulkRowInput {
  row: number;
  cells: Cell[];
}

/** The 0-based column that holds each field. */
export type BulkFieldMap = Partial<Record<BulkField, number>>;

export interface BulkMapping {
  fields: BulkFieldMap;
}

export interface BulkRowData {
  name?: string;
  code?: string;
  partNo?: string;
  category?: string;
  department?: Department;
  rack?: string;
  qty?: number;
  minStock?: number;
  tracking?: "bulk" | "serial";
  price?: number;
  /** Vendor names as typed, split on commas, semicolons or slashes. */
  vendors?: string[];
}

export interface BulkProblem {
  row: number;
  field: BulkField;
  message: string;
  fix: string;
}

export interface BulkPlannedRow {
  row: number;
  action: "add" | "update" | "error";
  /** The part an update changes, or the code a new part asks for. */
  sku?: string;
  data: BulkRowData;
  problems: BulkProblem[];
  /** The vendors the names resolved to. */
  supplierIds?: string[];
}

export interface BulkValidateResult {
  /** Rows that become new parts. */
  ready: number;
  /** Rows that match a part already in the app. */
  existing: number;
  problems: BulkProblem[];
}

export interface BulkImportResult {
  added: number;
  updated: number;
  skipped: number;
  newPartIds: string[];
}

export interface BulkValidateInput {
  rows: BulkRowInput[];
  mapping: BulkMapping;
}

export interface BulkImportInput extends BulkValidateInput {
  onExisting: OnExisting;
  userId: string;
}
