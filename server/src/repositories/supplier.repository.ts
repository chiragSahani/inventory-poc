import { isObjectIdOrHexString, Types, type HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { AppUser } from "../models/AppUser.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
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

export async function findSuppliersByIds(ids: string[]): Promise<SupplierHydrated[]> {
  return Supplier.find({ _id: { $in: ids } });
}

/** How many parts each vendor supplies, counting the older single supplier too. */
export async function countPartsBySupplier(ids: string[]): Promise<Map<string, number>> {
  const oids = ids.map((id) => new Types.ObjectId(id));
  const rows = await Part.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { $or: [{ supplier_ids: { $in: oids } }, { supplier_id: { $in: oids } }] } },
    { $project: { v: { $setUnion: [{ $ifNull: ["$supplier_ids", []] }, { $cond: [{ $ifNull: ["$supplier_id", false] }, ["$supplier_id"], []] }] } } },
    { $unwind: "$v" },
    { $match: { v: { $in: oids } } },
    { $group: { _id: "$v", n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [r._id.toString(), r.n]));
}

export async function findSupplierIdsByName(rx: RegExp): Promise<string[]> {
  const rows = await Supplier.find({ name: rx }, { _id: 1 }).lean<{ _id: Types.ObjectId }[]>();
  return rows.map((r) => r._id.toString());
}

export async function supplierHasHistory(id: string): Promise<boolean> {
  const [po, user] = await Promise.all([PurchaseOrder.exists({ supplier_id: id }), AppUser.exists({ supplier_id: id })]);
  return Boolean(po ?? user);
}

export async function deleteSupplierById(id: string): Promise<boolean> {
  await Part.updateMany({}, { $pull: { supplier_ids: new Types.ObjectId(id) } });
  await Part.updateMany({ supplier_id: new Types.ObjectId(id) }, { $unset: { supplier_id: 1 } });
  return (await Supplier.deleteOne({ _id: id })).deletedCount === 1;
}

export async function listSupplierNames(
  session?: DbSession,
): Promise<SupplierNameRaw[]> {
  return Supplier.find({}, { name: 1, blacklisted: 1 })
    .lean<SupplierNameRaw[]>()
    .session(session ?? null);
}
