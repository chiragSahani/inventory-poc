import {
  recordImport,
  recordImportRows,
  recordStockUnits,
} from "../lib/business-metrics.js";
import { withTransaction, type DbSession } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import { announceMovement } from "../lib/movement-events.js";
import { planBulk, type VendorInfo } from "../lib/sheets/bulk-plan.js";
import { toExistingKey } from "../mappers/part-import.mapper.js";
import {
  insertParts,
  listPartKeys,
  updatePartDetails,
} from "../repositories/part.repository.js";
import { listSupplierNames } from "../repositories/supplier.repository.js";
import {
  insertMoves,
  sumQtyBySkus,
} from "../repositories/stock-move.repository.js";
import type { PartDetailsUpdate, PartInsertDoc } from "../types/part.types.js";
import type { MoveInsertDoc } from "../types/stock-move.types.js";
import type {
  BulkImportInput,
  BulkImportResult,
  BulkPlannedRow,
  BulkValidateInput,
  BulkValidateResult,
} from "../types/parts-bulk.types.js";
import { AppError } from "../util/app-error.js";
import { allocatePartCodes } from "./part-code.service.js";

const MONGO_DUPLICATE_KEY = 11000;
const REF = "Parts import";

async function plan(
  input: BulkValidateInput,
  session?: DbSession,
): Promise<BulkPlannedRow[]> {
  const keys = await listPartKeys(session);
  const vendors = new Map<string, VendorInfo>(
    (await listSupplierNames(session)).map((v) => [
      v.name.toLowerCase(),
      { id: v._id.toString(), name: v.name, blacklisted: v.blacklisted ?? false },
    ]),
  );
  return planBulk(input.rows, input.mapping, keys.map(toExistingKey), vendors);
}

/** Reads only: tells the person what an import would do. */
export async function validateBulk(
  input: BulkValidateInput,
): Promise<BulkValidateResult> {
  const planned = await plan(input);
  recordImport("preview");
  return {
    ready: planned.filter((r) => r.action === "add").length,
    existing: planned.filter((r) => r.action === "update").length,
    problems: planned.flatMap((r) => r.problems),
  };
}

const priceFields = (price: number | undefined): Pick<PartInsertDoc, "price" | "price_source" | "price_at"> =>
  price === undefined ? {} : { price: price.toFixed(2), price_source: "Import", price_at: new Date() };

function toInsert(row: BulkPlannedRow, sku: string): PartInsertDoc {
  const { data } = row;
  return {
    ...priceFields(data.price),
    _id: sku,
    name: data.name ?? "",
    part_no: data.partNo,
    category: data.category,
    department: data.department,
    rack: data.rack,
    min_stock: data.minStock,
    tracking: data.tracking,
    supplier_ids: row.supplierIds,
  };
}

function toUpdate(row: BulkPlannedRow): PartDetailsUpdate {
  const { data } = row;
  const set = {
    name: data.name,
    part_no: data.partNo,
    category: data.category,
    department: data.department,
    rack: data.rack,
    min_stock: data.minStock,
    tracking: data.tracking,
    supplier_ids: data.vendors === undefined ? undefined : row.supplierIds,
    ...priceFields(data.price),
  };
  return {
    sku: row.sku ?? "",
    set: Object.fromEntries(
      Object.entries(set).filter(([, v]) => v !== undefined),
    ),
  };
}

const move = (
  sku: string,
  qty: number,
  type: "opening" | "adjust",
  userId: string,
): MoveInsertDoc => ({
  sku,
  qty,
  type,
  ref: REF,
  by_user: userId,
});

// The ledger is never edited: a new quantity for an existing part is an adjustment for the difference.
function adjustments(
  updates: BulkPlannedRow[],
  onHand: Map<string, number>,
  userId: string,
): MoveInsertDoc[] {
  return updates.flatMap((r) => {
    const sku = r.sku ?? "";
    const diff = (r.data.qty ?? 0) - (onHand.get(sku) ?? 0);
    return diff === 0 ? [] : [move(sku, diff, "adjust", userId)];
  });
}

async function write(
  adds: BulkPlannedRow[],
  updates: BulkPlannedRow[],
  userId: string,
  session: DbSession,
): Promise<string[]> {
  const generated = await allocatePartCodes(
    adds.filter((r) => r.sku === undefined).length,
    session,
  );
  const codes = adds.map((r) => r.sku ?? generated.shift() ?? "");
  const openings = adds.flatMap((r, i) =>
    (r.data.qty ?? 0) > 0
      ? [move(codes[i], r.data.qty ?? 0, "opening", userId)]
      : [],
  );
  const onHand = await sumQtyBySkus(
    updates.map((r) => r.sku ?? ""),
    session,
  );
  await insertParts(
    adds.map((r, i) => toInsert(r, codes[i])),
    session,
  );
  await insertMoves(
    [...openings, ...adjustments(updates, onHand, userId)],
    session,
  );
  await updatePartDetails(updates.map(toUpdate), session);
  return codes;
}

const isDuplicateKey = (err: unknown): boolean =>
  (err as { code?: number } | null)?.code === MONGO_DUPLICATE_KEY;

/** Rows with problems are left out; rows that match an existing part follow `onExisting`. One transaction. */
export async function importBulk(
  input: BulkImportInput,
): Promise<BulkImportResult> {
  try {
    const { planned, codes } = await withTransaction(async (session) => {
      const rows = await plan(input, session);
      const adds = rows.filter((r) => r.action === "add");
      const updates =
        input.onExisting === "update"
          ? rows.filter((r) => r.action === "update")
          : [];
      return {
        planned: rows,
        codes: await write(adds, updates, input.userId, session),
      };
    });
    const added = planned.filter((r) => r.action === "add").length;
    const updated =
      input.onExisting === "update"
        ? planned.filter((r) => r.action === "update").length
        : 0;
    const result = {
      added,
      updated,
      skipped: planned.length - added - updated,
      newPartIds: codes,
    };
    report(planned, result, input.userId);
    // New parts need figures even with nothing on the shelf, and a filled price changes what stock is worth.
    codes.forEach(announceMovement);
    if (updated > 0) for (const r of planned) if (r.action === "update" && r.data.price !== undefined) announceMovement(r.sku ?? "");
    return result;
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    throw new AppError(
      "IMPORT_CONFLICT",
      409,
      "A part code was taken while saving. Nothing was saved. Please try again.",
    );
  }
}

function report(
  planned: BulkPlannedRow[],
  result: BulkImportResult,
  userId: string,
): void {
  recordImport("commit");
  recordImportRows("add", result.added);
  recordImportRows("update", result.updated);
  recordImportRows("skip", result.skipped);
  const opening = planned
    .filter((r) => r.action === "add")
    .reduce((sum, r) => sum + (r.data.qty ?? 0), 0);
  if (opening > 0) recordStockUnits("opening", opening);
  logger.info(
    {
      event: "parts.import.committed",
      ...result,
      newPartIds: undefined,
      userId,
    },
    "parts.import.committed",
  );
}
