import type { Range, ReportChart, ReportTable } from "../lib/report/table.js";
import { periodOf } from "../lib/report/table.js";
import { supplierStats } from "../lib/supplier-stats.js";
import { posOrderedBetween } from "../repositories/report.repository.js";
import { PO_STATUS_LABEL } from "../lib/po-view.js";
import type { PurchaseOrderViewDto } from "../types/purchase-order.types.js";
import { toViews } from "./purchase-order-view.service.js";
import { topWithOther } from "./report-stock.service.js";

const round2 = (n: number): number => Math.round(n * 100) / 100;
const date = (iso?: string): string | null => (iso ? iso.slice(0, 10) : null);
const live = (o: PurchaseOrderViewDto): boolean => o.status !== "cancelled";

async function ordersIn(range: Range): Promise<PurchaseOrderViewDto[]> {
  return toViews(await posOrderedBetween(range.from, range.to));
}

const monthLabel = (iso: string): string => new Date(`${iso.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

function spendByMonth(orders: PurchaseOrderViewDto[]): ReportChart {
  const months = new Map<string, number>();
  for (const o of [...orders].reverse().filter(live)) {
    const key = (o.orderedAt ?? o.createdAt).slice(0, 7);
    months.set(key, (months.get(key) ?? 0) + o.totals.total);
  }
  return { kind: "bar", title: "Spend by month", unit: "money", points: [...months].map(([k, v]) => ({ label: monthLabel(k), value: round2(v) })) };
}

export async function purchasesReport(range: Range): Promise<ReportTable> {
  const orders = await ordersIn(range);
  const rows = orders.map((o) => ({
    id: o.id,
    supplier: o.supplierName,
    orderedOn: date(o.orderedAt),
    expectedOn: date(o.expectedOn),
    status: PO_STATUS_LABEL[o.status],
    lines: o.lines.length,
    total: o.totals.total,
    receivedOn: date(o.receivedAt),
  }));
  const spend = round2(orders.filter(live).reduce((s, o) => s + o.totals.total, 0));
  return {
    id: "purchases",
    title: "Purchase history",
    period: periodOf(range),
    columns: [
      { key: "id", label: "Order", type: "text" },
      { key: "supplier", label: "Vendor", type: "text" },
      { key: "orderedOn", label: "Ordered", type: "date" },
      { key: "expectedOn", label: "Expected", type: "date" },
      { key: "receivedOn", label: "Received", type: "date" },
      { key: "status", label: "Status", type: "text" },
      { key: "lines", label: "Lines", type: "int" },
      { key: "total", label: "Total with GST", type: "money" },
    ],
    rows,
    totals: { supplier: "Total, without cancelled orders", total: spend },
    facts: [
      { label: "Orders placed", value: orders.length, type: "int" },
      { label: "Spend", value: spend, type: "money" },
      { label: "Still open", value: orders.filter((o) => o.status === "sent" || o.status === "partly").length, type: "int" },
    ],
    chart: spendByMonth(orders),
    total: rows.length,
  };
}

export async function suppliersReport(range: Range, now: Date = new Date()): Promise<ReportTable> {
  const orders = await ordersIn(range);
  const by = new Map<string, PurchaseOrderViewDto[]>();
  for (const o of orders) by.set(o.supplierName, [...(by.get(o.supplierName) ?? []), o]);
  const rows = [...by].map(([supplier, list]) => {
    const stats = supplierStats(
      list.map((o) => ({
        stage: o.stage,
        cancelled: !live(o),
        orderedAt: o.orderedAt ? new Date(o.orderedAt) : undefined,
        expectedOn: o.expectedOn ? new Date(o.expectedOn) : undefined,
        receivedAt: o.receivedAt ? new Date(o.receivedAt) : undefined,
        value: o.totals.total,
      })),
      now,
    );
    return {
      supplier,
      orders: list.filter(live).length,
      cancelled: list.filter((o) => !live(o)).length,
      spend: round2(list.filter(live).reduce((s, o) => s + o.totals.total, 0)),
      onTime: stats.onTimePct,
      leadDays: stats.avgLeadDays,
      open: stats.openOrders,
    };
  }).sort((a, b) => b.spend - a.spend);
  const spend = round2(rows.reduce((s, r) => s + r.spend, 0));
  return {
    id: "suppliers",
    title: "Vendor performance",
    period: periodOf(range),
    columns: [
      { key: "supplier", label: "Vendor", type: "text" },
      { key: "orders", label: "Orders", type: "int" },
      { key: "cancelled", label: "Cancelled", type: "int" },
      { key: "open", label: "Still open", type: "int" },
      { key: "spend", label: "Spend", type: "money" },
      { key: "onTime", label: "On time", type: "pct" },
      { key: "leadDays", label: "Days to deliver", type: "decimal" },
    ],
    rows,
    totals: { supplier: "Total", orders: rows.reduce((s, r) => s + r.orders, 0), spend },
    facts: [
      { label: "Vendors used", value: rows.length, type: "int" },
      { label: "Spend", value: spend, type: "money" },
      { label: "Orders placed", value: orders.length, type: "int" },
    ],
    chart: { kind: "bar", title: "Spend by vendor", unit: "money", points: topWithOther(rows.map((r) => ({ label: r.supplier, value: r.spend })), 8) },
    total: rows.length,
  };
}
