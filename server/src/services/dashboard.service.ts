import {
  listInbox,
  listMyIssues,
  listMyReceives,
  listPendingRequests,
  listRecentMovements,
  lowStockReport,
  partCounts,
  pendingStats,
} from "../repositories/dashboard.repository.js";
import type {
  DashboardSummary,
  InboxInvoiceDto,
  LowStockDto,
  MovementDto,
  MyMovementDto,
  PendingRequestDto,
} from "../types/dashboard.types.js";

const NEW_PART_DAYS = 7;

export async function getSummary(): Promise<DashboardSummary> {
  const since = new Date(Date.now() - NEW_PART_DAYS * 86_400_000);
  const [pending, parts, stock] = await Promise.all([
    pendingStats(),
    partCounts(since),
    lowStockReport(1),
  ]);
  return {
    pendingRequests: pending.count,
    oldestPendingAt: pending.oldest?.toISOString() ?? null,
    lowStock: stock.low,
    outOfStock: stock.out,
    parts: parts.parts,
    categories: parts.categories,
    labelsToPrint: parts.unprinted,
    newPartsForLabels: parts.fresh,
  };
}

export async function getPendingRequests(
  limit: number,
): Promise<{ items: PendingRequestDto[]; total: number }> {
  const [rows, stats] = await Promise.all([
    listPendingRequests(limit),
    pendingStats(),
  ]);
  const items = rows.map((r) => ({
    id: r._id,
    sku: r.sku,
    partName: r.part_name ?? r.sku,
    mechanic: r.mechanic ?? "Unknown",
    qty: r.qty,
    createdAt: r.created_at.toISOString(),
    approvedBy: r.approved_roles,
  }));
  return { items, total: stats.count };
}

export async function getLowStock(
  limit: number,
): Promise<{ items: LowStockDto[]; total: number }> {
  const report = await lowStockReport(limit);
  const items = report.items.map((r) => ({
    sku: r._id,
    name: r.name,
    onHand: r.on_hand,
    reorderAt: r.min_stock,
  }));
  return { items, total: report.low };
}

export async function getRecentMovements(
  limit: number,
): Promise<MovementDto[]> {
  const rows = await listRecentMovements(limit);
  return rows.map((r) => ({
    id: r._id.toString(),
    kind: r.type === "issue" ? "issued" : "received",
    sku: r.sku,
    partName: r.part_name ?? r.sku,
    who: r.user_name ?? "the store",
    qty: Math.abs(r.qty),
    at: r.created_at.toISOString(),
  }));
}

export async function getInbox(
  unreadOnly: boolean,
  limit: number,
): Promise<{ items: InboxInvoiceDto[]; total: number }> {
  const { rows, total } = await listInbox(unreadOnly, limit);
  const items = rows.map((r) => ({
    id: r._id.toString(),
    supplier: r.supplier_name,
    number: r.invoice_no,
    at: r.created_at.toISOString(),
    kind: r.kind,
  }));
  return { items, total };
}

const startOfToday = (): Date => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

// What the signed-in person recorded today, newest first. "Today" is the server's calendar day.
export async function getMyDay(
  userId: string,
  limit: number,
): Promise<MyMovementDto[]> {
  const since = startOfToday();
  const [receives, issues] = await Promise.all([
    listMyReceives(userId, since, limit),
    listMyIssues(userId, since, limit),
  ]);
  const rows: MyMovementDto[] = [
    ...receives.map((r) => ({
      id: r._id.toString(),
      kind: "received" as const,
      pending: false,
      sku: r.sku,
      partName: r.part_name ?? r.sku,
      who: "you",
      qty: r.qty,
      at: r.created_at.toISOString(),
    })),
    ...issues.map((r) => ({
      id: r._id,
      kind: "issued" as const,
      pending: r.status === "pending",
      sku: r.sku,
      partName: r.part_name ?? r.sku,
      who: r.requested_by_name ?? r.machine ?? "",
      qty: r.qty,
      at: r.created_at.toISOString(),
    })),
  ];
  return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
