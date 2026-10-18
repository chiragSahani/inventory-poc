import type { HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { StockMove } from "../models/StockMove.js";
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
  PoStatus,
} from "../types/purchase-order.types.js";

export type PoHydrated = HydratedDocument<PurchaseOrderDoc>;

export function scopeFilter(scope: PoScope): Record<string, unknown> {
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
      cancelled_at: null,
    },
    { $set: { stage: "received", received_at: at } },
    { new: true, session },
  );
}

const OPEN = { $in: ["ordered", "transit"] };

/** The Mongo filter for a status tab. `today` is the start of today, UTC. */
export function statusFilter(status: PoStatus | "overdue", today: Date): Record<string, unknown> {
  switch (status) {
    case "draft":
      return { stage: "draft", cancelled_at: null };
    case "sent":
      return { stage: OPEN, cancelled_at: null, any_received: { $ne: true } };
    case "partly":
      return { stage: OPEN, cancelled_at: null, any_received: true };
    case "received":
      return { stage: "received", cancelled_at: null };
    case "cancelled":
      return { cancelled_at: { $ne: null } };
    case "overdue":
      return { stage: OPEN, cancelled_at: null, expected_on: { $lt: today } };
  }
}

export async function listPosFiltered(
  filter: Record<string, unknown>,
  page: number,
  limit: number,
): Promise<{ docs: PoHydrated[]; total: number }> {
  const [docs, total] = await Promise.all([
    PurchaseOrder.find(filter)
      .sort({ created_at: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    PurchaseOrder.countDocuments(filter),
  ]);
  return { docs, total };
}

export const countPos = (filter: Record<string, unknown>): Promise<number> => PurchaseOrder.countDocuments(filter);

/** Per order and part: what was received against it, net of undone receipts. The ledger is the truth. */
export async function receivedByPo(
  ids: string[],
  session?: DbSession,
): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();
  if (ids.length === 0) return out;
  const moves = await StockMove.find({ ref: { $in: ids }, type: "receive" }, { sku: 1, qty: 1, ref: 1 })
    .session(session ?? null)
    .lean<{ _id: unknown; sku: string; qty: number; ref: string }[]>();
  const undone = await StockMove.find({ reverses: { $in: moves.map((m) => m._id) } }, { reverses: 1 })
    .session(session ?? null)
    .lean<{ reverses: { toString(): string } }[]>();
  const gone = new Set(undone.map((u) => u.reverses.toString()));
  for (const m of moves) {
    if (gone.has(String(m._id))) continue;
    const bySku = out.get(m.ref) ?? new Map<string, number>();
    bySku.set(m.sku, (bySku.get(m.sku) ?? 0) + m.qty);
    out.set(m.ref, bySku);
  }
  return out;
}

/** The rate on each part's latest order line that has one, in a single pass. */
export async function latestRateBySkus(skus: string[]): Promise<Map<string, number>> {
  if (skus.length === 0) return new Map();
  const rows = await PurchaseOrder.aggregate<{ _id: string; rate: number }>([
    { $match: { lines: { $elemMatch: { sku: { $in: skus }, rate: { $gt: 0 } } } } },
    { $sort: { created_at: -1 } },
    { $unwind: "$lines" },
    { $match: { "lines.sku": { $in: skus }, "lines.rate": { $gt: 0 } } },
    { $group: { _id: "$lines.sku", rate: { $first: "$lines.rate" } } },
  ]);
  return new Map(rows.map((r) => [r._id, r.rate]));
}

export async function setPoFields(
  id: string,
  set: Record<string, unknown>,
  cond: Record<string, unknown> = {},
  session?: DbSession,
  unset: Record<string, 1> = {},
): Promise<PoHydrated | null> {
  const update = { $set: set, ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}) };
  return PurchaseOrder.findOneAndUpdate({ _id: id, ...cond }, update, { new: true, session });
}

export async function replaceDraftFields(
  id: string,
  set: Record<string, unknown>,
  unset: Record<string, 1>,
): Promise<PoHydrated | null> {
  return PurchaseOrder.findOneAndUpdate(
    { _id: id, stage: "draft", cancelled_at: null },
    { $set: set, ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}) },
    { new: true },
  );
}
