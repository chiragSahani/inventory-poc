import { isObjectIdOrHexString, type HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { Supplier, type SupplierDoc } from "../models/Supplier.js";
import type { SupplierNameRaw } from "../types/part-import.types.js";
import type {
  SupplierInsertDoc,
  SupplierSetDoc,
} from "../types/supplier.types.js";

type SupplierHydrated = HydratedDocument<SupplierDoc>;

export async function insertSupplier(
  doc: SupplierInsertDoc,
  session?: DbSession,
): Promise<SupplierHydrated> {
  const [created] = await Supplier.create([doc], { session });
  return created;
}

export async function findSupplierById(
  id: string,
  session?: DbSession,
): Promise<SupplierHydrated | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return Supplier.findById(id).session(session ?? null);
}

export async function listSuppliers(
  page: number,
  limit: number,
  session?: DbSession,
): Promise<{ docs: SupplierHydrated[]; total: number }> {
  const [docs, total] = await Promise.all([
    Supplier.find()
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .session(session ?? null),
    Supplier.countDocuments().session(session ?? null),
  ]);
  return { docs, total };
}

export async function updateSupplier(
  id: string,
  set: SupplierSetDoc,
  session?: DbSession,
): Promise<SupplierHydrated | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return Supplier.findOneAndUpdate(
    { _id: id },
    { $set: set },
    { new: true, session },
  );
}

export async function listSupplierNames(
  session?: DbSession,
): Promise<SupplierNameRaw[]> {
  return Supplier.find({}, { name: 1 })
    .lean<SupplierNameRaw[]>()
    .session(session ?? null);
}
