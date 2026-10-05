import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockCount, type StockCountDoc } from "../models/StockCount.js";
import { StockMove } from "../models/StockMove.js";
import type { PoHydrated } from "./purchase-order.repository.js";

export interface PartFacts {
  _id: string;
  name: string;
  category?: string | null;
  supplier_id?: { toString(): string } | null;
  supplier_ids?: { toString(): string }[];
  price?: { toString(): string } | null;
}

export const partFacts = (): Promise<PartFacts[]> =>
  Part.find({}, { name: 1, category: 1, supplier_id: 1, supplier_ids: 1, price: 1 }).lean<PartFacts[]>();

/** Orders placed in the stretch; drafts were never sent, so they are left out. */
export const posOrderedBetween = (from: Date, to: Date): Promise<PoHydrated[]> =>
  PurchaseOrder.find({ stage: { $ne: "draft" }, ordered_at: { $gte: from, $lt: to } }).sort({ ordered_at: -1, _id: -1 });

export interface MoveFacts {
  _id: { toString(): string };
  sku: string;
  qty: number;
  type: string;
  ref?: string;
  created_at: Date;
  unit_cost?: { toString(): string } | null;
  by_user?: { toString(): string } | null;
}

export interface MoveFilter {
  from: Date;
  to: Date;
  type?: string;
  sku?: string;
}

export async function movesBetween(f: MoveFilter, limit: number): Promise<{ rows: MoveFacts[]; total: number }> {
  const filter: Record<string, unknown> = { created_at: { $gte: f.from, $lt: f.to } };
  if (f.type) filter.type = f.type;
  if (f.sku) filter.sku = f.sku;
  const [rows, total] = await Promise.all([
    StockMove.find(filter).sort({ created_at: -1, _id: -1 }).limit(limit).lean<MoveFacts[]>(),
    StockMove.countDocuments(filter),
  ]);
  return { rows, total };
}

export const moveTypeCounts = (f: MoveFilter): Promise<{ _id: string; n: number; units: number }[]> =>
  StockMove.aggregate<{ _id: string; n: number; units: number }>([
    { $match: { created_at: { $gte: f.from, $lt: f.to }, ...(f.sku ? { sku: f.sku } : {}) } },
    { $group: { _id: "$type", n: { $sum: 1 }, units: { $sum: "$qty" } } },
  ]);

export const approvedCountsBetween = (from: Date, to: Date): Promise<(StockCountDoc & { _id: string })[]> =>
  StockCount.find({ status: "approved", approved_at: { $gte: from, $lt: to } }).sort({ approved_at: -1 }).lean<(StockCountDoc & { _id: string })[]>();
