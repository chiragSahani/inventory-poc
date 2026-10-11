import {
  listInbox,
  listMyIssues,
  listMyReceives,
  listRecentMovements,
  lowStockReport,
  partCounts,
  pendingStats,
} from "../repositories/dashboard.repository.js";
import {
  listRequestRows,
  requestMechanics,
  requestTotals,
  type RequestListRow,
  type RequestQuery,
} from "../repositories/request-list.repository.js";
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

const TAB_OF = { pending: "pending", approved: "approved", rejected: "declined", cancelled: "declined" } as const;

function toRequestDto(r: RequestListRow): PendingRequestDto {
  const dto: PendingRequestDto = {
    id: r._id,
    sku: r.sku,
    partName: r.part_name ?? r.sku,
    mechanic: r.mechanic_name,
    kind: r.kind ?? "issue",
    qty: r.qty,
    createdAt: r.created_at.toISOString(),
    approvedBy: r.approved_roles,
    status: TAB_OF[r.status],
    onHand: r.on_hand,
    reorderAt: r.min_stock ?? null,
    onOrder: r.on_order,
    requestedById: r.requested_by.toString(),
    requestedByRole: r.requested_by_role,
  };
  if (r.customer_id && r.customer_name) dto.customer = { id: r.customer_id.toString(), name: r.customer_name };
  if (r.supplier_id && r.vendor_name) dto.vendor = { id: r.supplier_id.toString(), name: r.vendor_name };
  if (r.ref) dto.ref = r.ref;
  if (r.handled_by) dto.handledBy = r.handled_by;
  if (r.handled_by_id) dto.handledById = r.handled_by_id.toString();
  if (r.handled_at) dto.handledAt = r.handled_at.toISOString();
  if (r.decline_reason) dto.reason = r.decline_reason;
  return dto;
}

export async function getRequests(query: RequestQuery): Promise<{
  items: PendingRequestDto[];
  total: number;
  totals: Record<string, number>;
  mechanics: string[];
}> {
  const [list, totals, mechanics] = await Promise.all([
    listRequestRows(query),
    requestTotals(),
    requestMechanics(query.status),
  ]);
  return { items: list.rows.map(toRequestDto), total: list.total, totals, mechanics };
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
