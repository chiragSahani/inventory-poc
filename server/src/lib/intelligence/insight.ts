import { weightedAverageCost } from "./cost.js";
import { classifyMovement } from "./movement.js";
import { daysOfCover, reorderPoint, safetyStock, suggestedOrderQty } from "./reorder.js";
import { DAY_MS, type Abc, type Move, type MovementClass } from "./types.js";
import { usageStats, type Usage } from "./usage.js";

export type LeadSource = "learned" | "part" | "default";

export interface PartFacts {
  sku: string;
  price: number | null;
  /** The lead time on the part itself, in days. */
  leadDays: number | null;
  moq?: number;
  packSize?: number;
}

export interface InsightRecord {
  sku: string;
  usage: Usage;
  leadTimeDays: number;
  leadTimeSource: LeadSource;
  safetyStock: number;
  reorderPoint: number;
  suggestedOrderQty: number;
  daysOfCover: number | null;
  onHand: number;
  onOrder: number;
  abc: Abc;
  movementClass: MovementClass;
  avgCost: number | null;
  stockValue: number;
  annualValue: number;
  computedAt: Date;
}

export const DEFAULT_LEAD_DAYS = 7;

const isIssue = (m: Move): boolean => m.type === "issue" || m.type === "reversal";

// What a part used in the last 12 months was worth: units issued times the average cost.
export function annualConsumption(moves: Move[], avgCost: number | null, now: Date): { units: number; value: number } {
  const since = now.getTime() - 365 * DAY_MS;
  const units = -moves.filter((m) => isIssue(m) && m.created_at.getTime() > since).reduce((s, m) => s + m.qty, 0);
  return { units, value: Math.max(0, units) * (avgCost ?? 0) };
}

function leadTime(partDays: number | null, learned: number | null): { days: number; source: LeadSource } {
  if (learned !== null) return { days: Math.max(1, Math.round(learned)), source: "learned" };
  if (partDays) return { days: partDays, source: "part" };
  return { days: DEFAULT_LEAD_DAYS, source: "default" };
}

interface BuildInput {
  part: PartFacts;
  moves: Move[];
  onOrder: number;
  learnedLeadDays: number | null;
  abc: Abc;
  now: Date;
  deadDays?: number;
}

export function buildInsight({ part, moves, onOrder, learnedLeadDays, abc, now, deadDays }: BuildInput): InsightRecord {
  const onHand = moves.reduce((s, m) => s + m.qty, 0);
  const usage = usageStats(moves, now);
  const avgCost = weightedAverageCost(moves, part.price);
  const lead = leadTime(part.leadDays, learnedLeadDays);
  const safety = safetyStock(abc, usage.stdDaily, lead.days);
  const rop = reorderPoint(usage.avgDaily, lead.days, safety);
  const first = moves.reduce<Date | null>((min, m) => (!min || m.created_at < min ? m.created_at : min), null);
  return {
    sku: part.sku,
    usage,
    leadTimeDays: lead.days,
    leadTimeSource: lead.source,
    safetyStock: safety,
    reorderPoint: rop,
    suggestedOrderQty: suggestedOrderQty({ reorderPoint: rop, avgDaily: usage.avgDaily, onHand, onOrder, moq: part.moq, packSize: part.packSize }),
    daysOfCover: daysOfCover(onHand, usage.avgDaily),
    onHand,
    onOrder,
    abc,
    movementClass: classifyMovement({ lastIssueAt: usage.lastIssueAt, firstMoveAt: first, pattern: usage.pattern, now, deadDays }),
    avgCost,
    stockValue: Math.max(0, onHand) * (avgCost ?? 0),
    annualValue: annualConsumption(moves, avgCost, now).value,
    computedAt: now,
  };
}
