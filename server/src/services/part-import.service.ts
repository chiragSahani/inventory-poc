import { withTransaction, type DbSession } from "../lib/db.js";
import { planRows, type PlanContext } from "../lib/sheets/parts-plan.js";
import { readSheet } from "../lib/sheets/read-sheet.js";
import { resolveMapping } from "../lib/sheets/resolve-mapping.js";
import { formatPartCode } from "../mappers/part.mapper.js";
import {
  toDetailsSet,
  toExistingKey,
  toImportResult,
  toInsertDoc,
  toOpeningMove,
  toRowDto,
  toSupplierName,
} from "../mappers/part-import.mapper.js";
import {
  bumpCounterBy,
  raiseCounter,
} from "../repositories/counter.repository.js";
import {
  insertParts,
  listPartKeys,
  maxSpCodeNumber,
  updatePartDetails,
} from "../repositories/part.repository.js";
import {
  insertMoves,
  sumQtyBySkus,
} from "../repositories/stock-move.repository.js";
import { listSupplierNames } from "../repositories/supplier.repository.js";
import type {
  CommitImportInput,
  ImportResultDto,
  PlannedRow,
  PreviewImportInput,
} from "../types/part-import.types.js";
import { AppError } from "../util/app-error.js";

const MONGO_DUPLICATE_KEY = 11000;

async function loadContext(session?: DbSession): Promise<PlanContext> {
  const [keys, suppliers] = await Promise.all([
    listPartKeys(session),
    listSupplierNames(session),
  ]);
  const existing = keys.map(toExistingKey);
  const onHand = await sumQtyBySkus(
    existing.map((p) => p.sku),
    session,
  );
  return { existing, suppliers: suppliers.map(toSupplierName), onHand };
}

export async function previewImport(
  input: PreviewImportInput,
): Promise<ImportResultDto> {
  const grid = readSheet(input.buffer, input.kind);
  const { mapping, columns } = resolveMapping(grid, input.mapping);
  const planned = planRows(grid.rows, mapping, await loadContext());
  return toImportResult(
    mapping.headerRow,
    columns,
    grid.warnings,
    planned.map(toRowDto),
    false,
  );
}

async function allocateCodes(
  count: number,
  session: DbSession,
): Promise<string[]> {
  if (count === 0) return [];
  await raiseCounter("part_seq", await maxSpCodeNumber(session), session);
  const end = await bumpCounterBy("part_seq", count, session);
  return Array.from({ length: count }, (_, i) =>
    formatPartCode(end - count + 1 + i),
  );
}

function assignCodes(planned: PlannedRow[], codes: string[]): PlannedRow[] {
  let next = 0;
  return planned.map((row) =>
    row.action === "add" ? { ...row, sku: codes[next++] } : row,
  );
}

async function writePlan(
  rows: PlannedRow[],
  userId: string,
  session: DbSession,
): Promise<void> {
  const now = new Date();
  const adds = rows.filter((r) => r.action === "add");
  const moves = adds.flatMap((r) => {
    const move = toOpeningMove(r, r.sku ?? "", userId);
    return move ? [move] : [];
  });
  const updates = rows
    .filter((r) => r.action === "update")
    .map((r) => ({ sku: r.sku ?? "", set: toDetailsSet(r, now) }))
    .filter((u) => Object.keys(u.set).length > 0);
  await insertParts(
    adds.map((r) => toInsertDoc(r, r.sku ?? "", now)),
    session,
  );
  await insertMoves(moves, session);
  await updatePartDetails(updates, session);
}

function assertNoErrors(planned: PlannedRow[]): void {
  const bad = planned.filter((r) => r.action === "error").length;
  if (bad > 0)
    throw new AppError(
      "IMPORT_HAS_ERRORS",
      400,
      `${bad} rows have problems. Check them in the preview and upload again.`,
    );
}

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number } | null)?.code === MONGO_DUPLICATE_KEY;
}

export async function commitImport(
  input: CommitImportInput,
): Promise<ImportResultDto> {
  const grid = readSheet(input.buffer, input.kind);
  const { mapping, columns } = resolveMapping(grid, input.mapping);
  try {
    const rows = await withTransaction(async (session) => {
      const planned = planRows(grid.rows, mapping, await loadContext(session));
      assertNoErrors(planned);
      const adds = planned.filter((r) => r.action === "add").length;
      const coded = assignCodes(planned, await allocateCodes(adds, session));
      await writePlan(coded, input.userId, session);
      return coded;
    });
    return toImportResult(
      mapping.headerRow,
      columns,
      grid.warnings,
      rows.map(toRowDto),
      true,
    );
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    throw new AppError(
      "IMPORT_CONFLICT",
      409,
      "A part code was taken while saving. Nothing was saved. Please try again.",
    );
  }
}
