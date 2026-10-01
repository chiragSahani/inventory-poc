import { Types, type HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { Part, type PartDoc } from "../models/Part.js";
import type {
  PartDetailsSet,
  PartDetailsUpdate,
  PartInsertDoc,
} from "../types/part.types.js";
import type { PartKeyRaw } from "../types/part-import.types.js";

export async function createPart(
  doc: PartInsertDoc,
): Promise<HydratedDocument<PartDoc>> {
  return Part.create(doc);
}

export async function findPartById(
  sku: string,
  session?: DbSession,
): Promise<HydratedDocument<PartDoc> | null> {
  return Part.findById(sku).session(session ?? null);
}

export async function listParts(
  page: number,
  limit: number,
): Promise<{ docs: HydratedDocument<PartDoc>[]; total: number }> {
  const [docs, total] = await Promise.all([
    Part.find()
      .sort({ _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Part.countDocuments(),
  ]);
  return { docs, total };
}

export async function findPartsByIds(
  skus: string[],
  session?: DbSession,
): Promise<HydratedDocument<PartDoc>[]> {
  return Part.find({ _id: { $in: skus } }).session(session ?? null);
}

export async function setPartSupplier(
  sku: string,
  supplierId: string | null,
  session?: DbSession,
): Promise<HydratedDocument<PartDoc> | null> {
  const update =
    supplierId === null
      ? { $unset: { supplier_id: 1 } }
      : { $set: { supplier_id: supplierId } };
  return Part.findOneAndUpdate({ _id: sku }, update, { new: true, session });
}

export async function setPartPrice(
  sku: string,
  price: string,
  at: Date,
  session: DbSession,
): Promise<void> {
  await Part.updateOne(
    { _id: sku },
    { $set: { price, price_source: "Invoice", price_at: at } },
    { session },
  );
}

export async function listPartKeys(session?: DbSession): Promise<PartKeyRaw[]> {
  return Part.find({}, { name: 1, part_no: 1, price: 1 })
    .lean<PartKeyRaw[]>()
    .session(session ?? null);
}

export async function insertParts(
  docs: PartInsertDoc[],
  session?: DbSession,
): Promise<void> {
  await Part.insertMany(docs, { session });
}

interface CastSet extends Omit<PartDetailsSet, "price" | "supplier_id"> {
  price?: Types.Decimal128;
  supplier_id?: Types.ObjectId;
}

type BulkOps = Parameters<typeof Part.bulkWrite>[0];

function castSet(set: PartDetailsSet): CastSet {
  const { price, supplier_id: supplierId, ...rest } = set;
  return {
    ...rest,
    ...(price === undefined
      ? {}
      : { price: Types.Decimal128.fromString(price) }),
    ...(supplierId === undefined
      ? {}
      : { supplier_id: new Types.ObjectId(supplierId) }),
  };
}

export async function updatePartDetails(
  updates: PartDetailsUpdate[],
  session?: DbSession,
): Promise<void> {
  if (updates.length === 0) return;
  const ops = updates.map((u) => ({
    updateOne: { filter: { _id: u.sku }, update: { $set: castSet(u.set) } },
  }));
  await Part.bulkWrite(ops as unknown as BulkOps, { session });
}

export async function maxSpCodeNumber(session?: DbSession): Promise<number> {
  const [row] = await Part.aggregate<{ _id: null; max: number }>([
    { $match: { _id: { $regex: /^SP-\d{1,9}$/ } } },
    {
      $group: {
        _id: null,
        max: { $max: { $toInt: { $substrBytes: ["$_id", 3, 9] } } },
      },
    },
  ]).session(session ?? null);
  return row?.max ?? 0;
}
