import { logger } from "../lib/logger.js";
import { classifyAbc } from "../lib/intelligence/abc.js";
import { explainCover, explainReorderPoint } from "../lib/intelligence/explain.js";
import { annualConsumption, buildInsight, type InsightRecord } from "../lib/intelligence/insight.js";
import { weightedAverageCost } from "../lib/intelligence/cost.js";
import { stockAlert, stockLevel, type StockAlertItem } from "../lib/stock-alert.js";
import type { Abc, Move } from "../lib/intelligence/types.js";
import type { PartInsightDoc } from "../models/PartInsight.js";
import {
  findInsight,
  learnedLeadDays,
  listInsights,
  loadMoves,
  loadParts,
  onOrderBySku,
  removeInsightsExcept,
  saveInsights,
  storedClasses,
  storedStock,
  type MoveRow,
  type PartRow,
} from "../repositories/insight.repository.js";
import { reservedQty } from "../repositories/insight-dashboard.repository.js";
import { findPartById, updatePartFields } from "../repositories/part.repository.js";
import type { InsightDto, InsightSummaryDto, RunsOutSoonest } from "../types/insight.types.js";
import { AppError } from "../util/app-error.js";

type Stored = PartInsightDoc & { _id: string };

const dec = (v: { toString(): string } | null | undefined): number | null => (v == null ? null : Number(v.toString()));

const groupBySku = (rows: MoveRow[]): Map<string, Move[]> => {
  const out = new Map<string, Move[]>();
  for (const r of rows) {
    const list = out.get(r.sku);
    if (list) list.push(r);
    else out.set(r.sku, [r]);
  }
  return out;
};

const factsOf = (p: PartRow): { sku: string; price: number | null; leadDays: number | null; moq?: number; packSize?: number } => ({
  sku: p._id,
  price: dec(p.price),
  leadDays: p.lead_days ?? null,
  moq: p.moq ?? undefined,
  packSize: p.pack_size ?? undefined,
});

// Every part, with ABC worked out across the whole range. This is the nightly run.
export async function recomputeAll(now: Date = new Date()): Promise<{ parts: number }> {
  const [parts, moves, onOrder, lead] = await Promise.all([loadParts(), loadMoves(), onOrderBySku(), learnedLeadDays()]);
  const bySku = groupBySku(moves);
  const value = new Map<string, number>();
  for (const p of parts) {
    const ms = bySku.get(p._id) ?? [];
    value.set(p._id, annualConsumption(ms, weightedAverageCost(ms, dec(p.price)), now).value);
  }
  const abc = classifyAbc([...value].map(([id, v]) => ({ id, value: v })));
  const records = parts.map((p) =>
    buildInsight({
      part: factsOf(p),
      moves: bySku.get(p._id) ?? [],
      onOrder: onOrder.get(p._id) ?? 0,
      learnedLeadDays: lead.get(p._id) ?? null,
      abc: abc.get(p._id) ?? "C",
      now,
    }),
  );
  await saveInsights(records);
  await removeInsightsExcept(parts.map((p) => p._id));
  logger.info({ event: "insights.recomputed", parts: parts.length }, "insights.recomputed");
  return { parts: parts.length };
}

// Just these parts, keeping the ABC class from the last full run. After a stock movement.
// Recomputes these parts and returns the ones that just got worse (newly low or out), for the phone alerts.
// A part with no earlier insight is new, so it has nothing to compare against and stays quiet.
export async function recomputeParts(skus: string[], now: Date = new Date()): Promise<StockAlertItem[]> {
  const [parts, moves, onOrder, lead, classes, before] = await Promise.all([
    loadParts(skus),
    loadMoves(skus),
    onOrderBySku(),
    learnedLeadDays(),
    storedClasses(skus),
    storedStock(skus),
  ]);
  const bySku = groupBySku(moves);
  const records: InsightRecord[] = parts.map((p) =>
    buildInsight({
      part: factsOf(p),
      moves: bySku.get(p._id) ?? [],
      onOrder: onOrder.get(p._id) ?? 0,
      learnedLeadDays: lead.get(p._id) ?? null,
      abc: (classes.get(p._id) ?? "C") as Abc,
      now,
    }),
  );
  await saveInsights(records);
  return records.flatMap((r, i) => {
    const part = parts[i]!;
    const was = before.get(r.sku);
    if (!was) return [];
    const manual = part.min_stock ?? null;
    const level = stockAlert(
      stockLevel(was.onHand, effectiveReorder(manual, was.reorderPoint)),
      stockLevel(r.onHand, effectiveReorder(manual, r.reorderPoint)),
    );
    return level ? [{ sku: r.sku, name: part.name, onHand: r.onHand, level }] : [];
  });
}

function healthBucket(r: Stored, level: number): "inStock" | "low" | "out" | "notMoving" {
  if (r.movement_class === "dead" && r.on_hand > 0) return "notMoving";
  if (r.on_hand <= 0) return "out";
  return r.on_hand <= level ? "low" : "inStock";
}

const effectiveReorder = (manual: number | null, suggested: number): number => manual ?? suggested;

function toDto(i: Stored, manual: number | null, reserved = 0): InsightDto {
  const lead = i.lead_time_days;
  return {
    sku: i._id,
    avgDailyUsage: i.avg_daily_usage,
    usagePattern: i.usage_pattern,
    confidence: i.usage_confidence,
    leadTimeDays: lead,
    leadTimeSource: i.lead_time_source,
    safetyStock: i.safety_stock,
    reorderPoint: { manual, suggested: i.reorder_point, effective: effectiveReorder(manual, i.reorder_point) },
    suggestedOrderQty: i.suggested_order_qty,
    daysOfCover: i.days_of_cover ?? null,
    onHand: i.on_hand,
    onOrder: i.on_order,
    abc: i.abc,
    movementClass: i.movement_class,
    avgCost: i.avg_cost ?? null,
    stockValue: i.stock_value,
    reserved,
    available: Math.max(0, i.on_hand - reserved),
    computedAt: i.computed_at.toISOString(),
    reasons: {
      cover: explainCover({ avgDaily: i.avg_daily_usage, leadDays: lead, pattern: i.usage_pattern as never }),
      reorderPoint: explainReorderPoint({ avgDaily: i.avg_daily_usage, leadDays: lead, safety: i.safety_stock }),
    },
  };
}

export async function getInsight(sku: string): Promise<InsightDto> {
  const [part, insight, reserved] = await Promise.all([findPartById(sku), findInsight(sku), reservedQty(sku)]);
  if (!part) throw new AppError("NOT_FOUND", 404, "Part not found.");
  if (!insight) throw new AppError("NOT_FOUND", 404, "No figures for this part yet. They are worked out every night.");
  return toDto(insight, part.min_stock ?? null, reserved);
}

// Take the suggested reorder point as the part's own. Until someone does, the manual level stands.
export async function acceptSuggestedReorder(sku: string): Promise<InsightDto> {
  const [part, insight] = await Promise.all([findPartById(sku), findInsight(sku)]);
  if (!part) throw new AppError("NOT_FOUND", 404, "Part not found.");
  if (!insight || insight.reorder_point <= 0)
    throw new AppError("NO_SUGGESTION", 409, "There is no suggestion for this part yet.");
  await updatePartFields(sku, { min_stock: insight.reorder_point }, {});
  return toDto(insight, insight.reorder_point, await reservedQty(sku));
}

export async function getSummary(): Promise<InsightSummaryDto> {
  const [rows, parts] = await Promise.all([listInsights(), loadParts()]);
  const meta = new Map(parts.map((p) => [p._id, p]));
  const summary: InsightSummaryDto = {
    stockValue: 0,
    deadStockValue: 0,
    valueByCategory: [],
    abc: { A: { parts: 0, value: 0 }, B: { parts: 0, value: 0 }, C: { parts: 0, value: 0 } },
    movement: { fast: 0, slow: 0, dead: 0 },
    health: { inStock: { parts: 0, value: 0 }, low: { parts: 0, value: 0 }, out: { parts: 0, value: 0 }, notMoving: { parts: 0, value: 0 } },
    toReorder: 0,
    runsOutSoonest: [],
    computedAt: null,
  };
  const categories = new Map<string, { value: number; parts: number }>();
  const soon: RunsOutSoonest[] = [];
  for (const r of rows) {
    const p = meta.get(r._id);
    if (!p) continue;
    const manual = p.min_stock ?? null;
    const level = effectiveReorder(manual, r.reorder_point);
    summary.stockValue += r.stock_value;
    summary.abc[r.abc].parts += 1;
    summary.abc[r.abc].value += r.stock_value;
    summary.movement[r.movement_class] += 1;
    const cat = categories.get(p.category ?? "Uncategorised") ?? { value: 0, parts: 0 };
    categories.set(p.category ?? "Uncategorised", { value: cat.value + r.stock_value, parts: cat.parts + 1 });
    const bucket = healthBucket(r, level);
    summary.health[bucket].parts += 1;
    summary.health[bucket].value += r.stock_value;
    if (r.movement_class === "dead") summary.deadStockValue += r.stock_value;
    if (r.on_hand <= level && r.on_order === 0 && (level > 0 || r.on_hand <= 0)) summary.toReorder += 1;
    if (r.days_of_cover != null && r.on_hand > 0)
      soon.push({
        sku: r._id,
        name: p.name,
        onHand: r.on_hand,
        daysOfCover: r.days_of_cover,
        avgDailyUsage: r.avg_daily_usage,
        leadTimeDays: r.lead_time_days,
        suggestedOrderQty: r.suggested_order_qty,
        reason: explainCover({ avgDaily: r.avg_daily_usage, leadDays: r.lead_time_days, pattern: r.usage_pattern as never }),
      });
    if (!summary.computedAt || r.computed_at.toISOString() > summary.computedAt) summary.computedAt = r.computed_at.toISOString();
  }
  summary.valueByCategory = [...categories].map(([category, v]) => ({ category, ...v })).sort((a, b) => b.value - a.value);
  summary.runsOutSoonest = soon.sort((a, b) => a.daysOfCover - b.daysOfCover).slice(0, 5);
  return summary;
}
