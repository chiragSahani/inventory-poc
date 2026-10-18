import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { getJson, sendJson } from "./http";

export type PeriodKey = "week" | "month" | "quarter";
export type Abc = "A" | "B" | "C";
export type MovementClass = "fast" | "slow" | "dead";

export const PERIOD_OPTIONS: { value: PeriodKey; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "quarter", label: "This quarter" },
];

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

export type HealthKey = "inStock" | "low" | "out" | "notMoving";

export interface Dashboard {
  period: { key: PeriodKey; label: string; previousLabel: string; from: string; to: string };
  kpis: {
    stockValue?: { value: number; deltaPct: number | null; spark: number[] };
    toReorder: { count: number; out: number; low: number };
    requests: { waiting: number; oldestAt: string | null };
    consumption?: { value: number; previous: number; deltaPct: number | null; bars: { label: string; value: number }[] };
  };
  byCategory?: { category: string; current: number; previous: number }[];
  health: Record<HealthKey, { parts: number; value?: number }>;
  runsOutSoonest: RunsOutSoonest[];
  mostUsed: {
    rank: number;
    sku: string;
    name: string;
    category: string | null;
    units: number;
    value?: number;
    trend: number[];
    onHand: number;
    daysOfCover: number | null;
    reason: string;
  }[];
  filters: { categories: string[]; mechanics: string[]; machines: string[] };
  computedAt: string | null;
}

export interface DashboardParams {
  period: PeriodKey;
  category: string;
  mechanic: string;
  machine: string;
}

export const INSIGHTS_KEY = ["insights"] as const;

export const dashboardOptions = (p: DashboardParams) =>
  queryOptions({
    queryKey: [...INSIGHTS_KEY, "dashboard", p],
    queryFn: () => {
      const q = new URLSearchParams({ period: p.period });
      if (p.category) q.set("category", p.category);
      if (p.mechanic) q.set("mechanic", p.mechanic);
      if (p.machine) q.set("machine", p.machine);
      return getJson<Dashboard>(`/api/insights/dashboard?${q}`);
    },
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    staleTime: 0,
  });

export interface PartInsight {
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
  reserved: number;
  available: number;
  abc: Abc;
  movementClass: MovementClass;
  avgCost?: number | null;
  stockValue?: number;
  computedAt: string;
  reasons: { cover: string; reorderPoint: string };
}

export const partInsightOptions = (sku: string) =>
  queryOptions({ queryKey: [...INSIGHTS_KEY, "part", sku], queryFn: () => getJson<PartInsight>(`/api/insights/parts/${encodeURIComponent(sku)}`), retry: false });

export interface PartHistory {
  levels: { date: string; onHand: number }[];
  usageByMechanic: { name: string; units: number }[];
}

export const partHistoryOptions = (sku: string) =>
  queryOptions({ queryKey: [...INSIGHTS_KEY, "history", sku], queryFn: () => getJson<PartHistory>(`/api/insights/parts/${encodeURIComponent(sku)}/history`) });

export interface PartPurchase {
  id: string;
  stage: string;
  supplier: string;
  qty: number;
  orderedAt: string | null;
  receivedAt: string | null;
  leadDays: number | null;
}

export const partPurchasesOptions = (sku: string) =>
  queryOptions({
    queryKey: [...INSIGHTS_KEY, "purchases", sku],
    queryFn: () => getJson<{ items: PartPurchase[] }>(`/api/insights/parts/${encodeURIComponent(sku)}/purchases`),
  });

export interface PartMove {
  id: string;
  type: string;
  qty: number;
  before: number;
  after: number;
  ref?: string;
  byName?: string;
  createdAt: string;
}

export const partMovesOptions = (sku: string, page: number, limit = 25) =>
  queryOptions({
    queryKey: [...INSIGHTS_KEY, "moves", sku, page],
    queryFn: () => getJson<{ items: PartMove[]; total: number; page: number; limit: number }>(`/api/parts/${encodeURIComponent(sku)}/moves?page=${page}&limit=${limit}`),
    placeholderData: keepPreviousData,
  });

export const acceptSuggestedReorder = (sku: string): Promise<PartInsight> =>
  sendJson<PartInsight>(`/api/insights/parts/${encodeURIComponent(sku)}/accept-reorder`, "POST", {});

// Works the figures out again for every part now, instead of waiting for the nightly run. Owner only.
export const refreshInsights = (): Promise<{ parts: number }> => sendJson<{ parts: number }>("/api/insights/run", "POST", {});

// The movement types in the words the store uses.
export const MOVE_LABEL: Record<string, string> = {
  opening: "Opening stock",
  receive: "Received",
  issue: "Issued",
  return: "Returned",
  adjust: "Adjusted",
  reversal: "Undone",
  count: "Stock count",
  transfer: "Moved",
};
