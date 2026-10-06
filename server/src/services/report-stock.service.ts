import { DAY_MS } from "../lib/intelligence/types.js";
import type { ChartPoint, ReportTable } from "../lib/report/table.js";
import { listInsights } from "../repositories/insight.repository.js";
import { partFacts, type PartFacts } from "../repositories/report.repository.js";
import { findSuppliersByIds } from "../repositories/supplier.repository.js";

const round2 = (n: number): number => Math.round(n * 100) / 100;
const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const dayOf = (d: Date): string => d.toISOString().slice(0, 10);

/** The biggest few as they are and the rest as one "Other", so a chart stays readable. */
export function topWithOther(items: ChartPoint[], keep = 7): ChartPoint[] {
  const sorted = items.filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  const rest = sorted.slice(keep).reduce((s, p) => s + p.value, 0);
  return rest > 0 ? [...sorted.slice(0, keep), { label: "Other", value: round2(rest) }] : sorted;
}

async function joined(): Promise<{ parts: Map<string, PartFacts>; insights: Awaited<ReturnType<typeof listInsights>> }> {
  const [parts, insights] = await Promise.all([partFacts(), listInsights()]);
  return { parts: new Map(parts.map((p) => [String(p._id), p])), insights };
}

export async function valuationReport(q: { category?: string }): Promise<ReportTable> {
  const { parts, insights } = await joined();
  const rows = insights
    .filter((i) => !q.category || parts.get(i._id)?.category === q.category)
    .map((i) => ({ sku: i._id, name: parts.get(i._id)?.name ?? i._id, category: parts.get(i._id)?.category ?? "Uncategorised", onHand: i.on_hand, unitCost: i.avg_cost ?? null, value: round2(i.stock_value) }))
    .sort((a, b) => b.value - a.value);
  const total = rows.reduce((s, r) => s + r.value, 0);
  const byCategory = new Map<string, number>();
  for (const r of rows) byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + r.value);
  return {
    id: "valuation",
    title: "Stock valuation",
    columns: [
      { key: "sku", label: "Code", type: "text" },
      { key: "name", label: "Part", type: "text" },
      { key: "category", label: "Category", type: "text" },
      { key: "onHand", label: "On hand", type: "int" },
      { key: "unitCost", label: "Average cost", type: "money" },
      { key: "value", label: "Value", type: "money" },
    ],
    rows,
    totals: { name: "Total", onHand: rows.reduce((s, r) => s + r.onHand, 0), value: round2(total) },
    facts: [
      { label: "Stock value", value: round2(total), type: "money" },
      { label: "Parts in stock", value: rows.filter((r) => r.onHand > 0).length, type: "int" },
      { label: "Out of stock", value: rows.filter((r) => r.onHand <= 0).length, type: "int" },
    ],
    chart: { kind: "donut", title: "Value by category", unit: "money", points: topWithOther([...byCategory].map(([label, value]) => ({ label, value: round2(value) }))) },
    total: rows.length,
  };
}

export async function deadSlowReport(q: { cls?: "dead" | "slow" }, now: Date = new Date()): Promise<ReportTable> {
  const { parts, insights } = await joined();
  const rows = insights
    .filter((i) => i.on_hand > 0 && (q.cls ? i.movement_class === q.cls : i.movement_class !== "fast"))
    .map((i) => ({
      sku: i._id,
      name: parts.get(i._id)?.name ?? i._id,
      category: parts.get(i._id)?.category ?? "Uncategorised",
      onHand: i.on_hand,
      value: round2(i.stock_value),
      lastIssued: i.last_issue_at ? dayOf(i.last_issue_at) : null,
      daysIdle: i.last_issue_at ? Math.floor((now.getTime() - i.last_issue_at.getTime()) / DAY_MS) : null,
      kind: i.movement_class === "dead" ? "Dead" : "Slow",
    }))
    .sort((a, b) => b.value - a.value);
  const sum = (kind: string): number => round2(rows.filter((r) => r.kind === kind).reduce((s, r) => s + r.value, 0));
  return {
    id: "dead-slow",
    title: "Dead and slow stock",
    columns: [
      { key: "sku", label: "Code", type: "text" },
      { key: "name", label: "Part", type: "text" },
      { key: "category", label: "Category", type: "text" },
      { key: "kind", label: "Movement", type: "text" },
      { key: "onHand", label: "On hand", type: "int" },
      { key: "value", label: "Value tied up", type: "money" },
      { key: "lastIssued", label: "Last issued", type: "date" },
      { key: "daysIdle", label: "Days idle", type: "int" },
    ],
    rows,
    totals: { name: "Total", value: round2(sum("Dead") + sum("Slow")) },
    facts: [
      { label: "Dead stock value", value: sum("Dead"), type: "money" },
      { label: "Slow stock value", value: sum("Slow"), type: "money" },
      { label: "Parts listed", value: rows.length, type: "int" },
    ],
    chart: { kind: "donut", title: "Money tied up", unit: "money", points: [{ label: "Dead", value: sum("Dead") }, { label: "Slow", value: sum("Slow") }].filter((p) => p.value > 0) },
    total: rows.length,
  };
}

export async function abcReport(): Promise<ReportTable> {
  const { parts, insights } = await joined();
  const sorted = [...insights].sort((a, b) => b.annual_value - a.annual_value);
  const all = sorted.reduce((s, i) => s + i.annual_value, 0);
  let running = 0;
  const rows = sorted.map((i) => {
    running += i.annual_value;
    return { sku: i._id, name: parts.get(i._id)?.name ?? i._id, category: parts.get(i._id)?.category ?? "Uncategorised", abc: i.abc, annual: round2(i.annual_value), share: pct(i.annual_value, all), cumulative: pct(running, all) };
  });
  const by = (c: string): typeof rows => rows.filter((r) => r.abc === c);
  const worth = (c: string): number => round2(by(c).reduce((s, r) => s + r.annual, 0));
  return {
    id: "abc",
    title: "ABC analysis",
    columns: [
      { key: "sku", label: "Code", type: "text" },
      { key: "name", label: "Part", type: "text" },
      { key: "category", label: "Category", type: "text" },
      { key: "abc", label: "Class", type: "text" },
      { key: "annual", label: "Used in a year", type: "money" },
      { key: "share", label: "Share", type: "pct" },
      { key: "cumulative", label: "Running share", type: "pct" },
    ],
    rows,
    facts: ["A", "B", "C"].map((c) => ({ label: `Class ${c}`, value: `${by(c).length} parts`, type: "text" as const, note: `${pct(worth(c), all)}% of use` })),
    chart: { kind: "donut", title: "Yearly use by class", unit: "money", points: ["A", "B", "C"].map((c) => ({ label: `Class ${c}`, value: worth(c) })).filter((p) => p.value > 0) },
    total: rows.length,
  };
}

export async function reorderReport(): Promise<ReportTable> {
  const { parts, insights } = await joined();
  const suppliers = new Map((await findSuppliersByIds([...new Set([...parts.values()].flatMap((p) => [p.supplier_id, ...(p.supplier_ids ?? [])]).filter(Boolean).map(String))])).map((s) => [s.id as string, s.name]));
  const rows = insights
    .filter((i) => i.suggested_order_qty > 0)
    .map((i) => {
      const p = parts.get(i._id);
      const vendor = p?.supplier_id ?? p?.supplier_ids?.[0];
      const cost = i.avg_cost ?? (p?.price ? Number(p.price.toString()) : null);
      return {
        sku: i._id,
        name: p?.name ?? i._id,
        supplier: vendor ? (suppliers.get(String(vendor)) ?? "Unknown vendor") : "No vendor",
        onHand: i.on_hand,
        onOrder: i.on_order,
        reorderAt: i.reorder_point,
        cover: i.days_of_cover == null ? null : Math.round(i.days_of_cover * 10) / 10,
        suggested: i.suggested_order_qty,
        estimate: cost === null ? null : round2(cost * i.suggested_order_qty),
      };
    })
    .sort((a, b) => (a.cover ?? Infinity) - (b.cover ?? Infinity));
  const spend = round2(rows.reduce((s, r) => s + (r.estimate ?? 0), 0));
  const bySupplier = new Map<string, number>();
  for (const r of rows) bySupplier.set(r.supplier, (bySupplier.get(r.supplier) ?? 0) + (r.estimate ?? 0));
  return {
    id: "reorder",
    title: "Reorder suggestions",
    columns: [
      { key: "sku", label: "Code", type: "text" },
      { key: "name", label: "Part", type: "text" },
      { key: "supplier", label: "Vendor", type: "text" },
      { key: "onHand", label: "On hand", type: "int" },
      { key: "onOrder", label: "On order", type: "int" },
      { key: "reorderAt", label: "Reorder at", type: "int" },
      { key: "cover", label: "Days of cover", type: "decimal" },
      { key: "suggested", label: "Suggested order", type: "int" },
      { key: "estimate", label: "Estimated cost", type: "money" },
    ],
    rows,
    totals: { name: "Total", estimate: spend },
    facts: [
      { label: "Parts to reorder", value: rows.length, type: "int" },
      { label: "Out of stock", value: rows.filter((r) => r.onHand <= 0).length, type: "int" },
      { label: "Estimated cost", value: spend, type: "money" },
    ],
    chart: { kind: "bar", title: "Estimated cost by vendor", unit: "money", points: topWithOther([...bySupplier].map(([label, value]) => ({ label, value: round2(value) })), 8) },
    total: rows.length,
  };
}
