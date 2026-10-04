import {
  toSupplierDto,
  toSupplierInsertDoc,
  toSupplierSetDoc,
} from "../mappers/supplier.mapper.js";
import {
  countPartsBySupplier,
  deleteSupplierById,
  findSupplierById,
  supplierHasHistory,
  insertSupplier,
  listSuppliers as listSuppliersInDb,
  updateSupplier as updateSupplierInDb,
} from "../repositories/supplier.repository.js";
import { statsFor } from "./supplier-overview.service.js";
import type {
  CreateSupplierInput,
  SupplierDto,
  UpdateSupplierInput,
} from "../types/supplier.types.js";
import { AppError } from "../util/app-error.js";

function notFound(): AppError {
  return new AppError("NOT_FOUND", 404, "Supplier not found.");
}

export async function createSupplier(
  input: CreateSupplierInput,
): Promise<SupplierDto> {
  return toSupplierDto(await insertSupplier(toSupplierInsertDoc(input)));
}

export async function getSupplier(id: string): Promise<SupplierDto> {
  const doc = await findSupplierById(id);
  if (!doc) throw notFound();
  return toSupplierDto(doc);
}

export async function listSuppliers(
  page: number,
  limit: number,
): Promise<{ items: SupplierDto[]; total: number }> {
  const { docs, total } = await listSuppliersInDb(page, limit);
  const ids = docs.map((d) => d.id as string);
  const [counts, stats] = await Promise.all([countPartsBySupplier(ids), statsFor(ids)]);
  return { items: docs.map((d) => ({ ...toSupplierDto(d), partCount: counts.get(d.id as string) ?? 0, stats: stats.get(d.id as string) })), total };
}

export async function updateSupplier(
  id: string,
  input: UpdateSupplierInput,
): Promise<SupplierDto> {
  const doc = await updateSupplierInDb(id, toSupplierSetDoc(input));
  if (!doc) throw notFound();
  return toSupplierDto(doc);
}

// A vendor that has been ordered from stays, for the history; it can be blacklisted instead.
export async function deleteSupplier(id: string): Promise<void> {
  if (!(await findSupplierById(id))) throw notFound();
  if (await supplierHasHistory(id)) {
    throw new AppError("SUPPLIER_HAS_HISTORY", 409, "This vendor has purchase orders, so it can't be deleted. Blacklist it instead.");
  }
  await deleteSupplierById(id);
}
