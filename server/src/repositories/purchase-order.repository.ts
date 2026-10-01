import type { HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import {
  PurchaseOrder,
  type PurchaseOrderDoc,
} from "../models/PurchaseOrder.js";
import type {
  PoCondition,
  PoInsertDoc,
  PoScope,
  PoSetDoc,
  PoStage,
} from "../types/purchase-order.types.js";

export type PoHydrated = HydratedDocument<PurchaseOrderDoc>;

function scopeFilter(scope: PoScope): Record<string, unknown> {
  if (scope.supplierId === null) return {};
  return { supplier_id: scope.supplierId, stage: { $ne: "draft" } };
}

export async function insertPo(
  doc: PoInsertDoc,
  session?: DbSession,
): Promise<PoHydrated> {
  const [created] = await PurchaseOrder.create([doc], { session });
  return created;
}

export async function findPoById(
  id: string,
  scope: PoScope,
  session?: DbSession,
): Promise<PoHydrated | null> {
  return PurchaseOrder.findOne({ _id: id, ...scopeFilter(scope) }).session(
    session ?? null,
  );
}

export async function listPos(
  scope: PoScope,
  stage: PoStage | undefined,
  page: number,
  limit: number,
  session?: DbSession,
): Promise<{ docs: PoHydrated[]; total: number }> {
  const filter = { $and: [scopeFilter(scope), stage ? { stage } : {}] };
  const [docs, total] = await Promise.all([
    PurchaseOrder.find(filter)
      .sort({ created_at: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .session(session ?? null),
    PurchaseOrder.countDocuments(filter).session(session ?? null),
  ]);
  return { docs, total };
}

export async function updatePoIf(
  id: string,
  scope: PoScope,
  cond: PoCondition,
  set: PoSetDoc,
  session?: DbSession,
): Promise<PoHydrated | null> {
  return PurchaseOrder.findOneAndUpdate(
    { $and: [{ _id: id }, scopeFilter(scope), cond] },
    { $set: set },
    { new: true, session },
  );
}

export async function receivePoIfOpen(
  id: string,
  at: Date,
  session: DbSession,
): Promise<PoHydrated | null> {
  return PurchaseOrder.findOneAndUpdate(
    {
      _id: id,
      stage: { $in: ["ordered", "transit"] },
      cant_supply: { $ne: true },
    },
    { $set: { stage: "received", received_at: at } },
    { new: true, session },
  );
}
