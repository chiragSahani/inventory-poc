import type { Abc, MovementClass } from "../lib/intelligence/types.js";

export interface InsightDto {
  sku: string;
  avgDailyUsage: number;
  usagePattern: string;
  confidence: string;
  leadTimeDays: number;
  leadTimeSource: "learned" | "part" | "default";
  safetyStock: number;
  reorderPoint: { manual: number | null; suggested: number; effective: number };
  suggestedOrderQty: number;
  daysOfCover: number | null;
  onHand: number;
  onOrder: number;
  abc: Abc;
  movementClass: MovementClass;
  avgCost: number | null;
  stockValue: number;
  reserved: number;
  available: number;
  computedAt: string;
  reasons: { cover: string; reorderPoint: string };
}

export interface RunsOutSoonest {
  sku: string;
  name: string;
  onHand: number;
  daysOfCover: number;
  avgDailyUsage: number;
  leadTimeDays: number;
  suggestedOrderQty: number;
  reason: string;
}

export interface InsightSummaryDto {
  stockValue: number;
  deadStockValue: number;
  valueByCategory: { category: string; value: number; parts: number }[];
  abc: Record<Abc, { parts: number; value: number }>;
  movement: Record<MovementClass, number>;
  health: Record<"inStock" | "low" | "out" | "notMoving", { parts: number; value: number }>;
  toReorder: number;
  runsOutSoonest: RunsOutSoonest[];
  computedAt: string | null;
}

export interface DashboardDto {
  period: { key: "week" | "month" | "quarter"; label: string; previousLabel: string; from: string; to: string };
  kpis: {
    stockValue: { value: number; deltaPct: number | null; spark: number[] };
    toReorder: { count: number; out: number; low: number };
    requests: { waiting: number; oldestAt: string | null };
    consumption: { value: number; previous: number; deltaPct: number | null; bars: { label: string; value: number }[] };
  };
  byCategory: { category: string; current: number; previous: number }[];
  health: InsightSummaryDto["health"];
  runsOutSoonest: RunsOutSoonest[];
  mostUsed: {
    rank: number;
    sku: string;
    name: string;
    category: string | null;
    units: number;
    value: number;
    trend: number[];
    onHand: number;
    daysOfCover: number | null;
    reason: string;
  }[];
  filters: { categories: string[]; mechanics: string[]; machines: string[] };
  computedAt: string | null;
}

export interface PartHistoryDto {
  levels: { date: string; onHand: number }[];
  usageByMechanic: { name: string; units: number }[];
}

export interface PartPurchaseDto {
  id: string;
  stage: string;
  supplier: string;
  qty: number;
  orderedAt: string | null;
  receivedAt: string | null;
  leadDays: number | null;
}
