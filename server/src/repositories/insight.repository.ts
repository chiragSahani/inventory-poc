import type { Move } from "../lib/intelligence/types.js";
import type { InsightRecord } from "../lib/intelligence/insight.js";
import { Part } from "../models/Part.js";
import { PartInsight, type PartInsightDoc } from "../models/PartInsight.js";
import { receivedByPo } from "./purchase-order.repository.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { Setting } from "../models/Setting.js";
import { StockMove } from "../models/StockMove.js";

export interface PartRow {
  _id: string;
  name: string;
  category?: string | null;
  min_stock?: number | null;
  price?: { toString(): string } | null;
  lead_days?: number | null;
  pack_size?: number | null;
  moq?: number | null;
}

export type MoveRow = Move & { sku: string };

const dec = (v: { toString(): string } | null | undefined): number | null => (v == null ? null : Number(v.toString()));

export async function loadParts(skus?: string[]): Promise<PartRow[]> {
  const filter = skus ? { _id: { $in: skus } } : {};
  return Part.find(filter, { name: 1, category: 1, min_stock: 1, price: 1, lead_days: 1, pack_size: 1, moq: 1 }).lean<PartRow[]>();
}

// Every move of the parts asked for, or of all parts. Held in memory for the run, which suits a store with a
// few thousand parts. Beyond that, group per part in the database.
export async function loadMoves(skus?: string[]): Promise<MoveRow[]> {
  const filter = skus ? { sku: { $in: skus } } : {};
  const rows = await StockMove.find(filter, { sku: 1, qty: 1, type: 1, created_at: 1, unit_cost: 1 }).lean<
    { sku: string; qty: number; type: string; created_at: Date; unit_cost?: { toString(): string } | null }[]
  >();
  return rows.map((r) => ({ sku: r.sku, qty: r.qty, type: r.type, created_at: r.created_at, unit_cost: dec(r.unit_cost) }));
}

// Units on order: what was placed on open purchase orders and has not arrived yet.
export async function onOrderBySku(): Promise<Map<string, number>> {
  const open = await PurchaseOrder.find(
    { stage: { $in: ["ordered", "transit"] }, cant_supply: { $ne: true }, cancelled_at: null },
    { lines: 1 },
  ).lean<{ _id: string; lines: { sku: string; qty: number }[] }[]>();
  const got = await receivedByPo(open.map((o) => o._id));
  const out = new Map<string, number>();
  for (const o of open)
    for (const l of o.lines) {
      const left = Math.max(0, l.qty - (got.get(o._id)?.get(l.sku) ?? 0));
      out.set(l.sku, (out.get(l.sku) ?? 0) + left);
    }
  return out;
}

// How long suppliers really take: days from order to receipt, averaged over a part's last five deliveries.
export async function learnedLeadDays(): Promise<Map<string, number>> {
  const rows = await PurchaseOrder.aggregate<{ _id: string; days: number[] }>([
    { $match: { stage: "received", ordered_at: { $ne: null }, received_at: { $ne: null } } },
    { $sort: { received_at: -1 } },
    { $unwind: "$lines" },
    { $group: { _id: "$lines.sku", days: { $push: { $divide: [{ $subtract: ["$received_at", "$ordered_at"] }, 86_400_000] } } } },
  ]);
  return new Map(
    rows.map((r) => {
      const last = r.days.slice(0, 5);
      return [r._id, last.reduce((a, d) => a + d, 0) / last.length];
    }),
  );
}

const BATCH = 200;

export async function saveInsights(records: InsightRecord[]): Promise<void> {
  for (let at = 0; at < records.length; at += BATCH) {
    await Promise.all(
      records.slice(at, at + BATCH).map((r) =>
        PartInsight.replaceOne(
          { _id: r.sku },
          {
            _id: r.sku,
            avg_daily_usage: r.usage.avgDaily,
            std_daily_usage: r.usage.stdDaily,
            usage_pattern: r.usage.pattern,
            usage_confidence: r.usage.confidence,
            last_issue_at: r.usage.lastIssueAt,
            lead_time_days: r.leadTimeDays,
            lead_time_source: r.leadTimeSource,
            safety_stock: r.safetyStock,
            reorder_point: r.reorderPoint,
            suggested_order_qty: r.suggestedOrderQty,
            days_of_cover: r.daysOfCover,
            on_hand: r.onHand,
            on_order: r.onOrder,
            abc: r.abc,
            movement_class: r.movementClass,
            avg_cost: r.avgCost,
            stock_value: r.stockValue,
            annual_value: r.annualValue,
            computed_at: r.computedAt,
          },
          { upsert: true },
        ),
      ),
    );
  }
}

export async function removeInsightsExcept(skus: string[]): Promise<void> {
  await PartInsight.deleteMany({ _id: { $nin: skus } });
}

export async function findInsight(sku: string): Promise<PartInsightDoc & { _id: string } | null> {
  return PartInsight.findById(sku).lean<PartInsightDoc & { _id: string }>();
}

export async function listInsights(): Promise<(PartInsightDoc & { _id: string })[]> {
  return PartInsight.find({}).lean<(PartInsightDoc & { _id: string })[]>();
}

export async function storedClasses(skus: string[]): Promise<Map<string, "A" | "B" | "C">> {
  const rows = await PartInsight.find({ _id: { $in: skus } }, { abc: 1 }).lean<{ _id: string; abc: "A" | "B" | "C" }[]>();
  return new Map(rows.map((r) => [r._id, r.abc]));
}

// One run a day across servers: the first to claim today's date wins, the others skip. Each job has its own key.
export async function storedStock(skus: string[]): Promise<Map<string, { onHand: number; reorderPoint: number }>> {
  const rows = await PartInsight.find({ _id: { $in: skus } }, { on_hand: 1, reorder_point: 1 }).lean<
    { _id: string; on_hand: number; reorder_point: number }[]
  >();
  return new Map(rows.map((r) => [r._id, { onHand: r.on_hand, reorderPoint: r.reorder_point }]));
}

export async function claimDailyRun(date: string, job = "intelligence_run"): Promise<boolean> {
  try {
    const res = await Setting.findOneAndUpdate(
      { _id: job, "value.date": { $ne: date } },
      { $set: { value: { date } } },
      { upsert: true, new: true },
    );
    return res !== null;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return false;
    throw err;
  }
}
