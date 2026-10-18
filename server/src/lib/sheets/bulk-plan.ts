import type { ExistingPartKey } from "../../types/part-import.types.js";
import type {
  BulkMapping,
  BulkPlannedRow,
  BulkProblem,
  BulkRowInput,
} from "../../types/parts-bulk.types.js";
import { AppError } from "../../util/app-error.js";
import { isBlankBulkRow, parseBulkRow } from "./bulk-row.js";
import { normKey } from "./cell-parse.js";

export const MAX_BULK_ROWS = 5000;

interface Seen {
  codes: Map<string, number>;
  partNos: Map<string, number>;
  names: Map<string, number>;
}

interface Index {
  byCode: Map<string, ExistingPartKey>;
  byPartNo: Map<string, ExistingPartKey>;
  byName: Map<string, ExistingPartKey[]>;
}

function indexOf(existing: ExistingPartKey[]): Index {
  const index: Index = {
    byCode: new Map(),
    byPartNo: new Map(),
    byName: new Map(),
  };
  for (const part of existing) {
    index.byCode.set(part.sku.toLowerCase(), part);
    const pn = normKey(part.partNo ?? "");
    if (pn !== "") {
      if (!index.byPartNo.has(pn)) index.byPartNo.set(pn, part);
      continue;
    }
    const key = normKey(part.name);
    index.byName.set(key, [...(index.byName.get(key) ?? []), part]);
  }
  return index;
}

type Match = ExistingPartKey | "many" | null;

// Code first, then part number. A row with neither is matched on its name against parts that have no part number.
function match(row: BulkPlannedRow, index: Index): Match {
  const { code, partNo, name } = row.data;
  const byCode =
    code === undefined ? undefined : index.byCode.get(code.toLowerCase());
  if (byCode) return byCode;
  const pn = normKey(partNo ?? "");
  if (pn !== "") return index.byPartNo.get(pn) ?? null;
  const same = index.byName.get(normKey(name ?? "")) ?? [];
  if (same.length > 1) return "many";
  return same[0] ?? null;
}

function twice(row: BulkPlannedRow, seen: Seen): BulkProblem | null {
  const { code, partNo, name } = row.data;
  const pn = normKey(partNo ?? "");
  const problem = (
    field: BulkProblem["field"],
    message: string,
    fix: string,
    also: number,
  ): BulkProblem => ({
    row: row.row,
    field,
    message: `${message} (also row ${also}).`,
    fix,
  });
  const byCode =
    code === undefined ? undefined : seen.codes.get(code.toLowerCase());
  if (byCode !== undefined)
    return problem(
      "code",
      `Code ${code} is used twice`,
      "Change one code or leave it empty.",
      byCode,
    );
  const byPn = pn === "" ? undefined : seen.partNos.get(pn);
  if (byPn !== undefined)
    return problem(
      "partNo",
      `Part number ${partNo} is used twice`,
      "Change one part number or leave it empty.",
      byPn,
    );
  const byName =
    code === undefined && pn === ""
      ? seen.names.get(normKey(name ?? ""))
      : undefined;
  if (byName !== undefined)
    return problem(
      "name",
      `${name} is listed twice`,
      "Remove one of the rows.",
      byName,
    );
  return null;
}

function remember(row: BulkPlannedRow, seen: Seen): void {
  const { code, partNo, name } = row.data;
  const pn = normKey(partNo ?? "");
  if (code !== undefined) seen.codes.set(code.toLowerCase(), row.row);
  if (pn !== "") seen.partNos.set(pn, row.row);
  if (code === undefined && pn === "")
    seen.names.set(normKey(name ?? ""), row.row);
}

function decide(row: BulkPlannedRow, index: Index, seen: Seen): void {
  const dup = twice(row, seen);
  if (dup) {
    row.problems.push(dup);
    return;
  }
  const found = match(row, index);
  if (found === "many") {
    row.problems.push({
      row: row.row,
      field: "name",
      message: `${row.data.name} matches more than one part.`,
      fix: "Add the code of the part you mean.",
    });
    return;
  }
  remember(row, seen);
  if (found) {
    row.action = "update";
    row.sku = found.sku;
    // An import only fills a missing price; one already set by hand stays.
    if (found.hasPrice) delete row.data.price;
    else needsPrice(row);
    return;
  }
  row.action = "add";
  row.sku = row.data.code;
  needsPrice(row);
}

// Every part has a price: a new one, or one that has none yet, can't come in without it.
function needsPrice(row: BulkPlannedRow): void {
  if (row.data.price !== undefined || row.problems.some((p) => p.field === "price")) return;
  row.problems.push({ row: row.row, field: "price", message: `${row.data.name} has no price.`, fix: "Write what one piece cost, like 450." });
  row.action = "error";
}

export interface VendorInfo {
  id: string;
  name: string;
  blacklisted: boolean;
}

function resolveVendors(row: BulkPlannedRow, vendors: Map<string, VendorInfo>): void {
  const ids: string[] = [];
  for (const name of row.data.vendors ?? []) {
    const found = vendors.get(name.toLowerCase());
    if (!found) {
      row.problems.push({ row: row.row, field: "vendors", message: `Vendor ${name} is not set up.`, fix: "Add the vendor under Vendors first, or fix the spelling." });
    } else if (found.blacklisted) {
      row.problems.push({ row: row.row, field: "vendors", message: `Vendor ${found.name} is blacklisted.`, fix: "Take it out of this row, or reinstate the vendor." });
    } else ids.push(found.id);
  }
  row.supplierIds = [...new Set(ids)];
}

export function planBulk(
  rows: BulkRowInput[],
  mapping: BulkMapping,
  existing: ExistingPartKey[],
  vendors: Map<string, VendorInfo> = new Map(),
): BulkPlannedRow[] {
  const index = indexOf(existing);
  const seen: Seen = { codes: new Map(), partNos: new Map(), names: new Map() };
  const planned: BulkPlannedRow[] = [];
  for (const input of rows) {
    if (isBlankBulkRow(input.cells, mapping.fields)) continue;
    if (planned.length >= MAX_BULK_ROWS) {
      throw new AppError(
        "TOO_MANY_ROWS",
        400,
        "The sheet has more than 5,000 rows. Split it into smaller files.",
      );
    }
    const { data, problems } = parseBulkRow(
      input.row,
      input.cells,
      mapping.fields,
    );
    const row: BulkPlannedRow = {
      row: input.row,
      action: "error",
      data,
      problems,
    };
    if (problems.length === 0) resolveVendors(row, vendors);
    if (row.problems.length === 0) decide(row, index, seen);
    planned.push(row);
  }
  return planned;
}
