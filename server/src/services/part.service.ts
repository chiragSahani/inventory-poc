import { recordStockUnits } from "../lib/business-metrics.js";
import { withTransaction } from "../lib/db.js";
import { announceMovement } from "../lib/movement-events.js";
import {
  toCreateOpeningMove,
  toPartDto,
  toPartInsertDoc,
  toPartPatch,
} from "../mappers/part.mapper.js";
import {
  createPart as createPartInDb,
  findPartById,
  updatePartFields,
} from "../repositories/part.repository.js";
import {
  insertMove,
  sumQtyBySku,
} from "../repositories/stock-move.repository.js";
import { Part } from "../models/Part.js";
import { listCategories, listPartRows } from "../repositories/part-list.repository.js";
import { findSuppliersByIds, findSupplierById } from "../repositories/supplier.repository.js";
import { AppError } from "../util/app-error.js";
import type {
  CreatePartInput,
  PartListDto,
  PartListItemDto,
  PartSearchQuery,
  PartWithStockDto,
  UpdatePartInput,
} from "../types/part.types.js";
import { countPartImages, findPartImage, insertPartImage } from "../repositories/part-image.repository.js";
import { allocatePartCodes } from "./part-code.service.js";
import { getStockOnHand, partCost } from "./stock.service.js";

async function requireVendors(ids: string[] | undefined): Promise<void> {
  if (!ids || ids.length === 0) return;
  const found = await findSuppliersByIds(ids);
  if (found.length !== new Set(ids).size) throw new AppError("NOT_FOUND", 404, "Vendor not found.");
  const bad = found.find((v) => v.blacklisted);
  if (bad) throw new AppError("SUPPLIER_BLACKLISTED", 409, `${bad.name} is blacklisted. Pick another vendor.`);
}

async function requireSupplier(supplierId: string): Promise<void> {
  if (!(await findSupplierById(supplierId)))
    throw new AppError("NOT_FOUND", 404, "Supplier not found.");
}

async function requireImages(ids: string[] | null | undefined): Promise<void> {
  if (!ids || ids.length === 0) return;
  if ((await countPartImages(ids)) !== new Set(ids).size) throw new AppError("NOT_FOUND", 404, "A picture was not found. Add it again.");
}

export async function addPartImage(file: { buffer: Buffer; type: string; name: string }): Promise<{ id: string }> {
  return { id: await insertPartImage({ data: file.buffer, type: file.type, name: file.name }) };
}

export async function getPartImage(id: string): Promise<{ data: Buffer; type: string }> {
  const file = await findPartImage(id);
  if (!file) throw new AppError("NOT_FOUND", 404, "Picture not found.");
  return { data: file.data, type: file.type };
}

function isIdDuplicate(err: unknown): boolean {
  const e = err as { code?: number; keyPattern?: Record<string, unknown> };
  return e?.code === 11000 && e.keyPattern?._id !== undefined;
}

function duplicateError(err: unknown, sku: string | undefined): AppError {
  if (sku !== undefined) {
    return new AppError(
      "PART_EXISTS",
      409,
      `A part with code ${sku} already exists.`,
    );
  }
  const taken = (err as { keyValue?: { _id?: string } }).keyValue?._id;
  return new AppError(
    "PART_EXISTS",
    409,
    `Another part took code ${taken ?? "this code"} while saving. Nothing was saved. Please try again.`,
  );
}

export async function createPart(
  input: CreatePartInput,
  userId: string,
): Promise<PartListItemDto> {
  if (input.supplierId) await requireSupplier(input.supplierId);
  await requireVendors(input.supplierIds);
  await requireImages(input.imageIds);
  try {
    const doc = await withTransaction(async (s) => {
      const sku = input.sku ?? (await allocatePartCodes(1, s))[0];
      const created = await createPartInDb(toPartInsertDoc(input, sku), s);
      if (input.openingStock > 0) {
        await insertMove(
          toCreateOpeningMove(sku, input.openingStock, userId),
          s,
        );
      }
      return created;
    });
    if (input.openingStock > 0) recordStockUnits("opening", input.openingStock);
    // Even with nothing on the shelf a new part needs its figures, or it is missing from the dashboard until night.
    announceMovement(doc._id);
    return { ...toPartDto(doc), onHand: input.openingStock };
  } catch (err) {
    if (!isIdDuplicate(err)) throw err;
    throw duplicateError(err, input.sku);
  }
}

/** `priceRequired`: the owner can't save a part that still has no price. */
export async function updatePart(
  sku: string,
  input: UpdatePartInput,
  priceRequired = false,
): Promise<PartListItemDto> {
  if (input.supplierId) await requireSupplier(input.supplierId);
  await requireVendors(input.supplierIds);
  await requireImages(input.imageIds);
  const current = await findPartById(sku);
  if (!current) throw new AppError("NOT_FOUND", 404, "Part not found.");
  if (priceRequired && current.price == null && input.price === undefined)
    throw new AppError("VALIDATION_ERROR", 400, "Enter the price.");
  const stored =
    current.price == null ? null : Number(current.price.toString());
  const changed =
    input.price !== undefined &&
    (stored === null ||
      Math.round(input.price * 100) !== Math.round(stored * 100));
  const { set, unset } = toPartPatch(input, changed ? new Date() : null);
  const hasWrite = Object.keys(set).length + Object.keys(unset).length > 0;
  const doc = hasWrite ? await updatePartFields(sku, set, unset) : current;
  if (!doc) throw new AppError("NOT_FOUND", 404, "Part not found.");
  // A new price changes what the stock is worth, and lead time, MOQ and pack size go into the reorder point and
  // suggested order, so any of them has the figures worked out again like after a movement.
  const differs = (next: number | null | undefined, now: number | null | undefined): boolean => next !== undefined && next !== (now ?? null);
  if (changed || differs(input.leadDays, current.lead_days) || differs(input.moq, current.moq) || differs(input.packSize, current.pack_size))
    announceMovement(sku);
  return { ...toPartDto(doc), onHand: await sumQtyBySku(sku) };
}

export async function getPartBySku(sku: string): Promise<PartWithStockDto> {
  const doc = await findPartById(sku);
  if (!doc) {
    throw new AppError("NOT_FOUND", 404, "Part not found.");
  }
  const onHand = await getStockOnHand(sku);
  const avgCost = await partCost(sku);
  const dto: PartWithStockDto = { ...toPartDto(doc), onHand };
  if (avgCost !== null) dto.avgCost = avgCost;
  return dto;
}

export async function listParts(query: PartSearchQuery): Promise<PartListDto> {
  const { page, limit } = query;
  const { rows, total, counts } = await listPartRows(query);
  const items = rows.map((row) => ({
    ...toPartDto(Part.hydrate(row)),
    onHand: row.onHand,
  }));
  return { items, total, page, limit, counts, categories: await listCategories() };
}
