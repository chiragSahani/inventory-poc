import { toPartDto, toPartInsertDoc } from "../mappers/part.mapper.js";
import {
  createPart as createPartInDb,
  findPartById,
  listParts as listPartsInDb,
  setPartSupplier as setPartSupplierInDb,
} from "../repositories/part.repository.js";
import { findSupplierById } from "../repositories/supplier.repository.js";
import { AppError } from "../util/app-error.js";
import type {
  CreatePartInput,
  PartDto,
  PartWithStockDto,
} from "../types/part.types.js";
import { getStockOnHand, partCost } from "./stock.service.js";

async function requireSupplier(supplierId: string): Promise<void> {
  if (!(await findSupplierById(supplierId)))
    throw new AppError("NOT_FOUND", 404, "Supplier not found.");
}

export async function setPartSupplier(
  sku: string,
  supplierId: string | null,
): Promise<PartDto> {
  if (supplierId !== null) await requireSupplier(supplierId);
  const doc = await setPartSupplierInDb(sku, supplierId);
  if (!doc) throw new AppError("NOT_FOUND", 404, "Part not found.");
  return toPartDto(doc);
}

export async function createPart(input: CreatePartInput): Promise<PartDto> {
  if (input.supplierId) await requireSupplier(input.supplierId);
  try {
    const doc = await createPartInDb(toPartInsertDoc(input));
    return toPartDto(doc);
  } catch (err) {
    const mongoErr = err as { code?: number };
    if (mongoErr.code === 11000) {
      throw new AppError(
        "PART_EXISTS",
        409,
        `A part with code ${input.sku} already exists.`,
      );
    }
    throw err;
  }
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

export async function listParts(
  page: number,
  limit: number,
): Promise<{ items: PartDto[]; total: number }> {
  const { docs, total } = await listPartsInDb(page, limit);
  return { items: docs.map(toPartDto), total };
}
