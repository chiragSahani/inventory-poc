import { buckets, pctChange, periodWindows, type PeriodKey } from "../lib/intelligence/periods.js";
import { DAY_MS } from "../lib/intelligence/types.js";
import { explainCover } from "../lib/intelligence/explain.js";
import { loadIssueMoves, pendingRequestStats, requestFilterOptions, requestInfo, type IssueMove, type RequestInfo } from "../repositories/insight-dashboard.repository.js";
import { listInsights, loadMoves, loadParts, type PartRow } from "../repositories/insight.repository.js";
import type { DashboardDto } from "../types/insight.types.js";
import { getSummary } from "./insight.service.js";

export interface DashboardQuery {
  period: PeriodKey;
  category?: string;
  mechanic?: string;
  machine?: string;
}

const TREND_WEEKS = 8;
const CACHE_MS = 5 * 60_000;

const dec = (v: { toString(): string } | null | undefined): number | null => (v == null ? null : Number(v.toString()));
const requestId = (ref?: string): string | null => /^(R-[A-Za-z0-9]+)/.exec(ref ?? "")?.[1] ?? null;

// Stock value at the end of each of the last eight weeks, from the ledger and today's average costs. Slow
// to work out and the same for everyone, so it is kept for a few minutes.
let seriesCache: { at: number; points: number[]; value: (d: Date) => number } | null = null;

async function stockValueSeries(now: Date, cost: Map<string, number>): Promise<{ points: number[]; at: (d: Date) => number }> {
  if (!seriesCache || now.getTime() - seriesCache.at > CACHE_MS) {
    const moves = await loadMoves();
    const bySku = new Map<string, { qty: number; t: number }[]>();
    for (const m of moves) {
      const list = bySku.get(m.sku) ?? [];
      list.push({ qty: m.qty, t: m.created_at.getTime() });
      bySku.set(m.sku, list);
    }
    const valueAt = (d: Date): number => {
      let total = 0;
      for (const [sku, list] of bySku) {
        const qty = list.reduce((s, m) => (m.t <= d.getTime() ? s + m.qty : s), 0);
        total += Math.max(0, qty) * (cost.get(sku) ?? 0);
      }
      return total;
    };
    const points = Array.from({ length: TREND_WEEKS }, (_, i) => valueAt(new Date(now.getTime() - (TREND_WEEKS - 1 - i) * 7 * DAY_MS)));
    seriesCache = { at: now.getTime(), points, value: valueAt };
  }
  return { points: seriesCache.points, at: seriesCache.value };
}

export const clearDashboardCache = (): void => {
  seriesCache = null;
};

function keep(m: IssueMove, part: PartRow | undefined, info: Map<string, RequestInfo>, q: DashboardQuery): boolean {
  if (q.category && part?.category !== q.category) return false;
  if (!q.mechanic && !q.machine) return true;
  const req = info.get(requestId(m.ref) ?? "");
  return !!req && (!q.mechanic || req.mechanic === q.mechanic) && (!q.machine || req.machine === q.machine);
}

const sumIn = (moves: IssueMove[], from: Date, to: Date, cost: (sku: string) => number): { units: number; value: number } => {
  let units = 0;
  let value = 0;
  for (const m of moves) {
    const t = m.created_at.getTime();
    if (t < from.getTime() || t >= to.getTime()) continue;
    units -= m.qty;
    value -= m.qty * cost(m.sku);
  }
  return { units, value };
};

export async function getDashboard(q: DashboardQuery, now: Date = new Date()): Promise<DashboardDto> {
  const w = periodWindows(q.period, now);
  const since = new Date(Math.min(w.prevFrom.getTime(), now.getTime() - TREND_WEEKS * 7 * DAY_MS));
  const [parts, insights, issues, summary, pending, options] = await Promise.all([
    loadParts(),
    listInsights(),
    loadIssueMoves(since),
    getSummary(),
    pendingRequestStats(),
    requestFilterOptions(),
  ]);
  const partOf = new Map(parts.map((p) => [p._id, p]));
  const insightOf = new Map(insights.map((i) => [i._id, i]));
  const cost = new Map(parts.map((p) => [p._id, insightOf.get(p._id)?.avg_cost ?? dec(p.price) ?? 0]));
  const costOf = (sku: string): number => cost.get(sku) ?? 0;
  const info = await requestInfo([...new Set(issues.flatMap((m) => requestId(m.ref) ?? []))]);
  const moves = issues.filter((m) => keep(m, partOf.get(m.sku), info, q));

  const current = sumIn(moves, w.from, w.to, costOf);
  const previous = sumIn(moves, w.prevFrom, w.prevTo, costOf);
  const bars = buckets(q.period, w.from, w.to).map((b) => ({ label: b.label, value: sumIn(moves, b.from, b.to, costOf).value }));

  const byCat = new Map<string, { current: number; previous: number }>();
  for (const p of parts) byCat.set(p.category ?? "Uncategorised", byCat.get(p.category ?? "Uncategorised") ?? { current: 0, previous: 0 });
  for (const m of moves) {
    const key = partOf.get(m.sku)?.category ?? "Uncategorised";
    const row = byCat.get(key) ?? { current: 0, previous: 0 };
    const t = m.created_at.getTime();
    const v = -m.qty * costOf(m.sku);
    if (t >= w.from.getTime() && t < w.to.getTime()) row.current += v;
    else if (t >= w.prevFrom.getTime() && t < w.prevTo.getTime()) row.previous += v;
    byCat.set(key, row);
  }

  const perSku = new Map<string, { units: number; value: number }>();
  for (const m of moves) {
    const t = m.created_at.getTime();
    if (t < w.from.getTime() || t >= w.to.getTime()) continue;
    const row = perSku.get(m.sku) ?? { units: 0, value: 0 };
    row.units -= m.qty;
    row.value -= m.qty * costOf(m.sku);
    perSku.set(m.sku, row);
  }
  const trend = (sku: string): number[] =>
    Array.from({ length: TREND_WEEKS }, (_, i) => {
      const end = new Date(now.getTime() - (TREND_WEEKS - 1 - i) * 7 * DAY_MS);
      const start = new Date(end.getTime() - 7 * DAY_MS);
      return sumIn(moves.filter((m) => m.sku === sku), start, end, costOf).units;
    });
  const mostUsed = [...perSku]
    .filter(([, v]) => v.units > 0)
    .sort((a, b) => b[1].value - a[1].value || b[1].units - a[1].units)
    .slice(0, 8)
    .map(([sku, v], i) => {
      const p = partOf.get(sku);
      const ins = insightOf.get(sku);
      return {
        rank: i + 1,
        sku,
        name: p?.name ?? sku,
        category: p?.category ?? null,
        units: v.units,
        value: v.value,
        trend: trend(sku),
        onHand: ins?.on_hand ?? 0,
        daysOfCover: ins?.days_of_cover ?? null,
        reason: ins ? explainCover({ avgDaily: ins.avg_daily_usage, leadDays: ins.lead_time_days, pattern: ins.usage_pattern as never }) : "",
      };
    });

  const series = await stockValueSeries(now, cost);
  return {
    period: { key: q.period, label: w.label, previousLabel: w.prevLabel, from: w.from.toISOString(), to: w.to.toISOString() },
    kpis: {
      stockValue: { value: summary.stockValue, deltaPct: pctChange(summary.stockValue, series.at(w.prevTo)), spark: series.points },
      toReorder: { count: summary.toReorder, out: summary.health.out.parts, low: summary.health.low.parts },
      requests: { waiting: pending.waiting, oldestAt: pending.oldestAt ? pending.oldestAt.toISOString() : null },
      consumption: { value: current.value, previous: previous.value, deltaPct: pctChange(current.value, previous.value), bars },
    },
    byCategory: [...byCat]
      .map(([category, v]) => ({ category, ...v }))
      .filter((c) => c.current > 0 || c.previous > 0)
      .sort((a, b) => b.current - a.current)
      .slice(0, 8),
    health: summary.health,
    runsOutSoonest: summary.runsOutSoonest,
    mostUsed,
    filters: { categories: [...new Set(parts.flatMap((p) => p.category ?? []))].sort((a, b) => a.localeCompare(b)), ...options },
    computedAt: summary.computedAt,
  };
}
