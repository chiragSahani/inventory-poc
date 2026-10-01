import {
  toSupplierDto,
  toSupplierInsertDoc,
  toSupplierSetDoc,
} from "../mappers/supplier.mapper.js";
import {
  findSupplierById,
  insertSupplier,
  listSuppliers as listSuppliersInDb,
  updateSupplier as updateSupplierInDb,
} from "../repositories/supplier.repository.js";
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
  return { items: docs.map(toSupplierDto), total };
}

export async function updateSupplier(
  id: string,
  input: UpdateSupplierInput,
): Promise<SupplierDto> {
  const doc = await updateSupplierInDb(id, toSupplierSetDoc(input));
  if (!doc) throw notFound();
  return toSupplierDto(doc);
}
