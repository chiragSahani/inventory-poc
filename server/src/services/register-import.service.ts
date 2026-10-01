import { normKey } from "../lib/sheets/cell-parse.js";
import { withTransaction, type DbSession } from "../lib/db.js";
import {
  openingAt,
  parseRegisterLayout,
  parseRegisterRows,
} from "../lib/sheets/register.js";
import { detectKind, readSheet } from "../lib/sheets/read-sheet.js";
import { findPartById, insertParts } from "../repositories/part.repository.js";
import { insertMoves } from "../repositories/stock-move.repository.js";
import type {
  RegisterReport,
  RegisterRow,
} from "../types/register-import.types.js";
import type { MoveInsertDoc } from "../types/stock-move.types.js";
import { AppError } from "../util/app-error.js";

const REF = "Register import";

type Outcome =
  | { kind: "created" }
  | { kind: "existing" }
  | { kind: "conflict"; existingName: string };

function toMoves(row: RegisterRow, openAt: Date | undefined): MoveInsertDoc[] {
  const moves: MoveInsertDoc[] = row.moves.map((m) => ({
    sku: row.sku,
    qty: m.qty,
    type: m.qty > 0 ? "receive" : "issue",
    ref: REF,
    created_at: m.at,
  }));
  if (row.opening <= 0) return moves;
  const opening: MoveInsertDoc = {
    sku: row.sku,
    qty: row.opening,
    type: "opening",
    ref: REF,
    created_at: openAt,
  };
  return [opening, ...moves];
}

async function processRow(
  row: RegisterRow,
  moves: MoveInsertDoc[],
  dryRun: boolean,
  session?: DbSession,
): Promise<Outcome> {
  const found = await findPartById(row.sku, session);
  if (found) {
    return normKey(found.name) === normKey(row.name)
      ? { kind: "existing" }
      : { kind: "conflict", existingName: found.name };
  }
  if (dryRun) return { kind: "created" };
  await insertParts(
    [
      {
        _id: row.sku,
        name: row.name,
        part_no: row.partNo,
        tracking: "bulk",
      },
    ],
    session,
  );
  await insertMoves(moves, session);
  return { kind: "created" };
}

function applyOutcome(
  report: RegisterReport,
  row: RegisterRow,
  outcome: Outcome,
  moveCount: number,
): void {
  const line = { row: row.row, sku: row.sku, name: row.name, moves: moveCount };
  if (outcome.kind === "conflict") {
    report.conflicts.push({
      row: row.row,
      sku: row.sku,
      name: row.name,
      existingName: outcome.existingName,
    });
    return;
  }
  if (outcome.kind === "existing") {
    report.existing.push(line);
    return;
  }
  report.created.push(line);
  if (!report.dryRun) report.movesCreated += moveCount;
}

function checkFinal(report: RegisterReport, row: RegisterRow): void {
  if (row.finalValue === null || row.finalValue === row.computed) return;
  report.mismatches.push({
    row: row.row,
    sku: row.sku,
    name: row.name,
    opening: row.opening,
    moves: row.computed - row.opening,
    final: row.finalValue,
  });
}

export async function importRegister(
  buf: Buffer,
  opts: { dryRun: boolean },
): Promise<RegisterReport> {
  const kind = detectKind(buf);
  if (kind === null || kind === "csv")
    throw new AppError("REGISTER_FORMAT", 400, "Use an Excel register file.");
  const grid = readSheet(buf, kind);
  const layout = parseRegisterLayout(grid.rows);
  const rows = parseRegisterRows(grid.rows, layout);
  const openAt = openingAt(layout);
  const report: RegisterReport = {
    dryRun: opts.dryRun,
    headerRow: layout.headerRow,
    dateColumns: layout.dateCols.map((c) => `${c.letter}: ${c.header}`),
    created: [],
    existing: [],
    conflicts: [],
    mismatches: [],
    rowErrors: [],
    warnings: [...grid.warnings, ...layout.warnings],
    movesCreated: 0,
  };
  for (const row of rows) {
    if (row.errors.length > 0) {
      report.rowErrors.push({ row: row.row, message: row.errors.join(" ") });
      continue;
    }
    const moves = toMoves(row, openAt);
    const outcome = opts.dryRun
      ? await processRow(row, moves, true)
      : await withTransaction((s) => processRow(row, moves, false, s));
    applyOutcome(report, row, outcome, moves.length);
    if (outcome.kind !== "conflict") checkFinal(report, row);
    for (const w of row.warnings) report.warnings.push(`Row ${row.row}: ${w}`);
  }
  return report;
}
