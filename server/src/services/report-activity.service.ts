import type { Range, ReportTable } from "../lib/report/table.js";
import { periodOf } from "../lib/report/table.js";
import { loadIssueMoves, requestInfo } from "../repositories/insight-dashboard.repository.js";
import { listInsights } from "../repositories/insight.repository.js";
import { approvedCountsBetween, moveTypeCounts, movesBetween, partFacts } from "../repositories/report.repository.js";
import { findPartsByIds } from "../repositories/part.repository.js";
import { namesByIds } from "../repositories/user.repository.js";
import { topWithOther } from "./report-stock.service.js";

const round2 = (n: number): number => Math.round(n * 100) / 100;
const dec = (v: { toString(): string } | null | undefined): number | null => (v == null ? null : Number(v.toString()));
const requestId = (ref?: string): string | null => /^(R-[A-Za-z0-9]+)/.exec(ref ?? "")?.[1] ?? null;

export type ConsumptionBy = "part" | "category" | "machine" | "mechanic";
const BY_LABEL: Record<ConsumptionBy, string> = { part: "Part", category: "Category", machine: "Machine", mechanic: "Department" };

export const MOVE_LABEL: Record<string, string> = {
  opening: "Opening stock",
  receive: "Received",
  issue: "Issued",
  return: "Returned",
  adjust: "Adjustment",
  reversal: "Undone",
  count: "Stock count",
  transfer: "Transfer",
};

interface Total {
  units: number;
  value: number;
  issues: number;
}

export async function consumptionReport(range: Range, by: ConsumptionBy = "part"): Promise<ReportTable> {
  const length = range.to.getTime() - range.from.getTime();
  const prevFrom = new Date(range.from.getTime() - length);
  const [parts, insights, moves] = await Promise.all([partFacts(), listInsights(), loadIssueMoves(prevFrom)]);
  const part = new Map(parts.map((p) => [String(p._id), p]));
  const cost = new Map(insights.map((i) => [i._id, i.avg_cost ?? dec(part.get(i._id)?.price) ?? 0]));
  const info = by === "machine" || by === "mechanic" ? await requestInfo([...new Set(moves.map((m) => requestId(m.ref)).filter((r): r is string => r !== null))]) : new Map();

  const groupOf = (sku: string, ref?: string): string => {
    if (by === "part") return sku;
    if (by === "category") return part.get(sku)?.category ?? "Uncategorised";
    return info.get(requestId(ref) ?? "")?.[by] || "No request";
  };
  const groups = new Map<string, Total>();
  let before = 0;
  for (const m of moves) {
    const t = m.created_at.getTime();
    const value = -m.qty * (cost.get(m.sku) ?? 0);
    if (t < range.from.getTime()) {
      before += value;
      continue;
    }
    if (t >= range.to.getTime()) continue;
    const key = groupOf(m.sku, m.ref);
    const g = groups.get(key) ?? { units: 0, value: 0, issues: 0 };
    g.units -= m.qty;
    g.value += value;
    g.issues += m.qty < 0 ? 1 : 0;
    groups.set(key, g);
  }
  const rows = [...groups]
    .map(([key, g]) => ({
      sku: by === "part" ? key : null,
      name: by === "part" ? (part.get(key)?.name ?? key) : key,
      category: by === "part" ? (part.get(key)?.category ?? "Uncategorised") : null,
      issues: g.issues,
      units: g.units,
      value: round2(g.value),
    }))
    .filter((r) => r.units !== 0)
    .sort((a, b) => b.value - a.value);
  const value = round2(rows.reduce((s, r) => s + r.value, 0));
  const change = before > 0 ? Math.round(((value - before) / before) * 1000) / 10 : null;
  return {
    id: "consumption",
    title: "Consumption",
    period: periodOf(range),
    columns: [
      ...(by === "part" ? [{ key: "sku", label: "Code", type: "text" as const }] : []),
      { key: "name", label: BY_LABEL[by], type: "text" },
      ...(by === "part" ? [{ key: "category", label: "Category", type: "text" as const }] : []),
      { key: "issues", label: "Times issued", type: "int" },
      { key: "units", label: "Units used", type: "int" },
      { key: "value", label: "Value used", type: "money" },
    ],
    rows,
    totals: { name: "Total", units: rows.reduce((s, r) => s + r.units, 0), value },
    facts: [
      { label: "Value used", value, type: "money" },
      { label: "Units used", value: rows.reduce((s, r) => s + r.units, 0), type: "int" },
      { label: "Against the period before", value: change, type: "pct" },
    ],
    chart: { kind: "bar", title: `Value used, by ${BY_LABEL[by].toLowerCase()}`, unit: "money", points: topWithOther(rows.map((r) => ({ label: r.name, value: r.value })), 9) },
    total: rows.length,
  };
}

export async function movementsReport(range: Range, q: { type?: string; sku?: string }, limit: number): Promise<ReportTable> {
  const filter = { from: range.from, to: range.to, type: q.type, sku: q.sku };
  const [{ rows, total }, kinds] = await Promise.all([movesBetween(filter, limit), moveTypeCounts(filter)]);
  const [parts, users] = await Promise.all([
    findPartsByIds([...new Set(rows.map((r) => r.sku))]),
    namesByIds([...new Set(rows.map((r) => r.by_user?.toString()).filter((u): u is string => !!u))]),
  ]);
  const name = new Map(parts.map((p) => [String(p._id), p.name]));
  const table = rows.map((r) => ({
    at: r.created_at.toISOString(),
    sku: r.sku,
    name: name.get(r.sku) ?? r.sku,
    kind: MOVE_LABEL[r.type] ?? r.type,
    qty: r.qty,
    unitCost: dec(r.unit_cost),
    ref: r.ref ?? null,
    by: r.by_user ? (users.get(r.by_user.toString()) ?? "Unknown") : null,
  }));
  const sum = (pick: (n: number) => boolean): number => kinds.reduce((s, k) => (pick(k.units) ? s + k.units : s), 0);
  return {
    id: "movements",
    title: "Stock movements",
    period: periodOf(range),
    columns: [
      { key: "at", label: "When", type: "datetime" },
      { key: "sku", label: "Code", type: "text" },
      { key: "name", label: "Part", type: "text" },
      { key: "kind", label: "What happened", type: "text" },
      { key: "qty", label: "Change", type: "int" },
      { key: "unitCost", label: "Unit cost", type: "money" },
      { key: "ref", label: "Reference", type: "text" },
      { key: "by", label: "By", type: "text" },
    ],
    rows: table,
    facts: [
      { label: "Movements", value: kinds.reduce((s, k) => s + k.n, 0), type: "int" },
      { label: "Units in", value: sum((n) => n > 0), type: "int" },
      { label: "Units out", value: -sum((n) => n < 0), type: "int" },
    ],
    chart: { kind: "bar", title: "Movements by kind", unit: "int", points: kinds.map((k) => ({ label: MOVE_LABEL[k._id] ?? k._id, value: k.n })).sort((a, b) => b.value - a.value) },
    total,
  };
}

export async function countVariancesReport(range: Range): Promise<ReportTable> {
  const counts = await approvedCountsBetween(range.from, range.to);
  const parts = await findPartsByIds([...new Set(counts.flatMap((c) => c.lines.map((l) => l.sku)))]);
  const name = new Map(parts.map((p) => [String(p._id), p.name]));
  const rows = counts.flatMap((c) =>
    c.lines
      .filter((l) => l.counted != null && l.expected != null && l.counted !== l.expected)
      .map((l) => {
        const diff = (l.counted as number) - (l.expected as number);
        return { count: c._id, on: (c.approved_at as Date).toISOString().slice(0, 10), sku: l.sku, name: name.get(l.sku) ?? l.sku, expected: l.expected as number, counted: l.counted as number, diff, value: round2(diff * (l.cost ?? 0)) };
      }),
  );
  const accuracy = counts.filter((c) => c.accuracy_pct != null);
  const gross = rows.reduce((s, r) => s + Math.abs(r.value), 0);
  return {
    id: "count-variances",
    title: "Stock count differences",
    period: periodOf(range),
    columns: [
      { key: "count", label: "Count", type: "text" },
      { key: "on", label: "Approved", type: "date" },
      { key: "sku", label: "Code", type: "text" },
      { key: "name", label: "Part", type: "text" },
      { key: "expected", label: "System had", type: "int" },
      { key: "counted", label: "Counted", type: "int" },
      { key: "diff", label: "Difference", type: "int" },
      { key: "value", label: "Value of difference", type: "money" },
    ],
    rows,
    totals: { name: "Net", value: round2(rows.reduce((s, r) => s + r.value, 0)) },
    facts: [
      { label: "Counts approved", value: counts.length, type: "int" },
      { label: "Average accuracy", value: accuracy.length ? Math.round(accuracy.reduce((s, c) => s + (c.accuracy_pct as number), 0) / accuracy.length) : null, type: "pct" },
      { label: "Value of differences, ignoring sign", value: round2(gross), type: "money" },
    ],
    chart: {
      kind: "bar",
      title: "Value of differences by count",
      unit: "money",
      points: counts.map((c) => ({ label: c._id, value: round2(rows.filter((r) => r.count === c._id).reduce((s, r) => s + Math.abs(r.value), 0)) })).filter((p) => p.value > 0),
    },
    total: rows.length,
  };
}
