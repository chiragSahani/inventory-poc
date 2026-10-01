import type {
  ColumnInfo,
  ImportMapping,
  SheetGrid,
} from "../../types/part-import.types.js";
import { AppError } from "../../util/app-error.js";
import { letterOf } from "./cell-parse.js";
import {
  applyMapping,
  detectColumns,
  fieldsOf,
  findHeaderRow,
} from "./parts-columns.js";

export interface ResolvedMapping {
  mapping: ImportMapping;
  columns: ColumnInfo[];
}

const invalid = (message: string): AppError =>
  new AppError("VALIDATION_ERROR", 400, message);

function checkRange(headers: unknown[], mapping: ImportMapping): void {
  for (const index of Object.values(mapping.fields)) {
    if (index >= headers.length)
      throw invalid(`Column ${letterOf(index)} is not in the file.`);
  }
}

export function resolveMapping(
  grid: SheetGrid,
  given: ImportMapping | undefined,
): ResolvedMapping {
  if (given) {
    const headers = grid.rows[given.headerRow - 1];
    if (!headers) throw invalid("Mapping could not be read.");
    checkRange(headers, given);
    return { mapping: given, columns: applyMapping(headers, given) };
  }
  const headerRow = findHeaderRow(grid.rows);
  if (headerRow === null)
    throw new AppError(
      "HEADER_NOT_FOUND",
      400,
      "Couldn't find the column titles. One of the first 10 rows needs a Name column.",
    );
  const columns = detectColumns(grid.rows[headerRow - 1]);
  const fields = fieldsOf(columns);
  if (fields.name === undefined)
    throw invalid("Choose the column with the part name.");
  return { mapping: { headerRow, fields }, columns };
}
