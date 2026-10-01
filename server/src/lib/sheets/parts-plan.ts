import { normaliseSupplierName } from "../../mappers/invoice-draft.mapper.js";
import type {
  ExistingPartKey,
  ImportMapping,
  PlannedRow,
  SupplierName,
} from "../../types/part-import.types.js";
import { AppError } from "../../util/app-error.js";
import { normKey } from "./cell-parse.js";
import { isBlankRow, parseRow, type FieldMap } from "./parts-row.js";

export const MAX_DATA_ROWS = 5000;

export interface PlanContext {
  existing: ExistingPartKey[];
  suppliers: SupplierName[];
  onHand: Map<string, number>;
}

interface State {
  byKey: Map<string, ExistingPartKey[]>;
  byPartNo: Map<string, ExistingPartKey>;
  seenKeys: Map<string, number>;
  seenPartNos: Map<string, { row: number; key: string }>;
  suppliers: Map<string, string[]>;
}

export const keyOf = (name: string, partNo?: string | null): string =>
  `${normKey(name)}|${normKey(partNo ?? "")}`;

function pushTo<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function buildState(ctx: PlanContext): State {
  const state: State = {
    byKey: new Map(),
    byPartNo: new Map(),
    seenKeys: new Map(),
    seenPartNos: new Map(),
    suppliers: new Map(),
  };
  for (const part of ctx.existing) {
    pushTo(state.byKey, keyOf(part.name, part.partNo), part);
    const pn = normKey(part.partNo ?? "");
    if (pn !== "" && !state.byPartNo.has(pn)) state.byPartNo.set(pn, part);
  }
  for (const s of ctx.suppliers)
    pushTo(state.suppliers, normaliseSupplierName(s.nameLc), s.id);
  return state;
}

function partNoWarning(
  row: PlannedRow,
  key: string,
  state: State,
): string | null {
  const partNo = row.data.partNo;
  const pn = normKey(partNo ?? "");
  if (partNo === undefined || pn === "") return null;
  const owner = state.byPartNo.get(pn);
  if (owner && keyOf(owner.name, owner.partNo) !== key)
    return `Part number ${partNo} is already used by ${owner.sku} (${owner.name}).`;
  const earlier = state.seenPartNos.get(pn);
  if (!earlier) {
    state.seenPartNos.set(pn, { row: row.row, key });
    return null;
  }
  return earlier.key === key
    ? null
    : `Part number ${partNo} is already used by row ${earlier.row}.`;
}

function resolveSupplier(row: PlannedRow, state: State): void {
  const text = row.data.supplier;
  if (text === undefined) return;
  const ids = state.suppliers.get(normaliseSupplierName(text)) ?? [];
  if (ids.length === 1) row.supplierId = ids[0];
  else if (ids.length === 0)
    row.warnings.push(
      `Supplier "${text}" not found. Add it under Suppliers first. Left blank.`,
    );
  else
    row.warnings.push(
      `More than one supplier is called "${text}". Left blank.`,
    );
}

function markUpdate(
  row: PlannedRow,
  part: ExistingPartKey,
  ctx: PlanContext,
): void {
  row.action = "update";
  row.sku = part.sku;
  const onHand = ctx.onHand.get(part.sku) ?? 0;
  const { qty, price } = row.data;
  if (qty !== undefined && qty !== onHand)
    row.warnings.push(
      `Stock is ${onHand} in the app; the sheet says ${qty}. Stock was not changed.`,
    );
  if (price === undefined) return;
  if (part.hasPrice)
    row.warnings.push("Price not changed; this part already has a price.");
  else row.applyPrice = true;
}

function decide(
  row: PlannedRow,
  key: string,
  state: State,
  ctx: PlanContext,
): void {
  const earlier = state.seenKeys.get(key);
  if (earlier !== undefined) {
    row.action = "skip";
    row.warnings.push(`Repeats row ${earlier}.`);
    return;
  }
  state.seenKeys.set(key, row.row);
  const warning = partNoWarning(row, key, state);
  if (warning) row.warnings.push(warning);
  const matches = state.byKey.get(key) ?? [];
  if (matches.length > 1) {
    row.action = "skip";
    const codes = matches.map((m) => m.sku).join(", ");
    row.warnings.push(`Matches more than one part (${codes}). Not changed.`);
    return;
  }
  resolveSupplier(row, state);
  if (matches.length === 1) markUpdate(row, matches[0], ctx);
  else {
    row.action = "add";
    row.applyPrice = row.data.price !== undefined;
  }
}

function planOne(
  cells: unknown[],
  rowNumber: number,
  fields: FieldMap,
  state: State,
  ctx: PlanContext,
): PlannedRow {
  const { data, errors, warnings } = parseRow(cells, fields);
  const row: PlannedRow = {
    row: rowNumber,
    action: "error",
    data,
    errors,
    warnings,
    applyPrice: false,
  };
  if (data.name === undefined) return row;
  const key = keyOf(data.name, data.partNo);
  if (errors.length > 0) {
    if (!state.seenKeys.has(key)) state.seenKeys.set(key, rowNumber);
    return row;
  }
  decide(row, key, state, ctx);
  return row;
}

export function planRows(
  grid: unknown[][],
  mapping: ImportMapping,
  ctx: PlanContext,
): PlannedRow[] {
  const state = buildState(ctx);
  const planned: PlannedRow[] = [];
  for (let i = mapping.headerRow; i < grid.length; i++) {
    if (isBlankRow(grid[i], mapping.fields)) continue;
    if (planned.length >= MAX_DATA_ROWS)
      throw new AppError(
        "TOO_MANY_ROWS",
        400,
        "The sheet has more than 5,000 rows. Split it into smaller files.",
      );
    planned.push(planOne(grid[i], i + 1, mapping.fields, state, ctx));
  }
  return planned;
}
