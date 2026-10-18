import { isOverdue, poStatus, poTotals } from "../lib/po-view.js";
import { toDateOnly, toPurchaseOrderDto } from "../mappers/purchase-order.mapper.js";
import { findPartsByIds } from "../repositories/part.repository.js";
import {
  countPos,
  findPoById,
  listPosFiltered,
  receivedByPo,
  scopeFilter,
  statusFilter,
  type PoHydrated,
} from "../repositories/purchase-order.repository.js";
import { findSupplierIdsByName, findSuppliersByIds } from "../repositories/supplier.repository.js";
import type { AuthUser } from "../types/auth.types.js";
import type {
  ListPurchaseOrdersQuery,
  PoStatus,
  PurchaseOrderViewDto,
} from "../types/purchase-order.types.js";
import { AppError } from "../util/app-error.js";
import { escapeRegex } from "../util/regex.util.js";
import { scopeFor } from "./purchase-order-query.service.js";

export const startOfTodayUtc = (): Date => new Date(`${toDateOnly(new Date())}T00:00:00.000Z`);

/** Adds names, what has been received, the status and the money to a batch of orders. */
export async function toViews(docs: PoHydrated[]): Promise<PurchaseOrderViewDto[]> {
  const ids = docs.map((d) => String(d._id));
  const skus = [...new Set(docs.flatMap((d) => d.lines.map((l) => l.sku)))];
  const [received, suppliers, parts] = await Promise.all([
    receivedByPo(ids),
    findSuppliersByIds([...new Set(docs.flatMap((d) => (d.supplier_id ? [d.supplier_id.toString()] : [])))]),
    findPartsByIds(skus),
  ]);
  const supplierName = new Map(suppliers.map((s) => [s.id as string, s.name]));
  const partName = new Map(parts.map((p) => [String(p._id), p.name]));
  const today = toDateOnly(new Date());
  return docs.map((doc) => {
    const base = toPurchaseOrderDto(doc);
    const got = received.get(base.id);
    const lines = base.lines.map((l) => ({ ...l, name: partName.get(l.sku) ?? l.sku, receivedQty: got?.get(l.sku) ?? 0 }));
    const status: PoStatus = poStatus({ stage: base.stage, cancelled: base.cancelledAt !== undefined, lines });
    return {
      ...base,
      supplierName: base.supplierId ? (supplierName.get(base.supplierId) ?? "Unknown vendor") : "No vendor yet",
      lines,
      status,
      overdue: isOverdue(status, base.expectedOn, today),
      totals: poTotals(lines),
    };
  });
}

export async function viewOf(id: string, user: AuthUser): Promise<PurchaseOrderViewDto> {
  const doc = await findPoById(id, await scopeFor(user));
  if (!doc) throw new AppError("NOT_FOUND", 404, `Purchase order ${id} not found.`);
  return (await toViews([doc]))[0];
}

async function searchFilter(q: string): Promise<Record<string, unknown>> {
  const rx = new RegExp(escapeRegex(q), "i");
  const supplierIds = await findSupplierIdsByName(rx);
  return { $or: [{ _id: rx }, { supplier_id: { $in: supplierIds } }] };
}

const TABS = ["draft", "sent", "partly", "received", "cancelled", "overdue"] as const;

export async function listPoViews(
  user: AuthUser,
  query: ListPurchaseOrdersQuery,
): Promise<{ items: PurchaseOrderViewDto[]; total: number; totals: Record<string, number> }> {
  const scope = scopeFilter(await scopeFor(user));
  const today = startOfTodayUtc();
  const shared: Record<string, unknown>[] = [scope];
  if (query.supplierId) shared.push({ supplier_id: query.supplierId });
  if (query.stage) shared.push({ stage: query.stage });
  if (query.q) shared.push(await searchFilter(query.q));
  const filter = { $and: [...shared, query.status ? statusFilter(query.status, today) : {}] };
  const [{ docs, total }, all, ...counts] = await Promise.all([
    listPosFiltered(filter, query.page, query.limit),
    countPos({ $and: shared }),
    ...TABS.map((t) => countPos({ $and: [...shared, statusFilter(t, today)] })),
  ]);
  const totals: Record<string, number> = { all };
  TABS.forEach((t, i) => (totals[t] = counts[i]));
  return { items: await toViews(docs), total, totals };
}
