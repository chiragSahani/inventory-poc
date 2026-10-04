import { withTransaction } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import {
  hasOrderedReorder,
  insertOrderedReorder,
  listPartsToOrder,
  orderOpenReorder,
  type LowPartRow,
} from "../repositories/low-stock.repository.js";
import { findSuppliersByIds } from "../repositories/supplier.repository.js";
import { findPartsByIds } from "../repositories/part.repository.js";
import {
  listReorders,
  type ReorderRow,
} from "../repositories/reorder.repository.js";
import type {
  LowStockItemDto,
  LowStockStatus,
  LowStockTotals,
  OrderItemInput,
} from "../types/low-stock.types.js";
import { AppError } from "../util/app-error.js";
import { suggestedQty } from "./reorder.service.js";

function fromPart(p: LowPartRow): LowStockItemDto {
  const dto: LowStockItemDto = {
    partId: p._id,
    name: p.name,
    onHand: p.on_hand,
    reorderAt: p.min_stock,
    suggestedQty: suggestedQty(p.min_stock, p.on_hand),
  };
  if (p.part_no) dto.partNo = p.part_no;
  const vendor = p.supplier_id ?? p.supplier_ids?.[0];
  if (vendor) dto.supplierId = vendor.toString();
  if (p.price) dto.price = Number(p.price.toString());
  return dto;
}

function fromOrder(r: ReorderRow): LowStockItemDto {
  const dto: LowStockItemDto = {
    partId: r.sku,
    name: r.part_name ?? r.sku,
    onHand: r.on_hand,
    reorderAt: r.min_stock ?? 0,
    suggestedQty: suggestedQty(r.min_stock ?? null, r.on_hand),
    orderedQty: r.qty,
    orderedAt: r.updated_at.toISOString(),
  };
  if (r.part_no) dto.partNo = r.part_no;
  return dto;
}

export async function getLowStock(status: LowStockStatus): Promise<{
  items: LowStockItemDto[];
  totals: LowStockTotals;
  oldestOrderedAt: string | null;
}> {
  const [toOrder, ordered] = await Promise.all([
    listPartsToOrder(),
    listReorders({ status: "ordered" }),
  ]);
  const out = toOrder.filter((p) => p.on_hand <= 0).length;
  const oldest = ordered.reduce<Date | null>(
    (min, r) => (!min || r.updated_at < min ? r.updated_at : min),
    null,
  );
  const items = status === "ordered" ? ordered.map(fromOrder) : toOrder.map(fromPart);
  const vendors = await findSuppliersByIds([...new Set(items.flatMap((i) => (i.supplierId ? [i.supplierId] : [])))]);
  const names = new Map(vendors.map((v) => [v.id as string, v.name]));
  for (const i of items) if (i.supplierId && names.has(i.supplierId)) i.supplierName = names.get(i.supplierId);
  return {
    items,
    totals: {
      out,
      low: toOrder.length - out,
      toOrder: toOrder.length,
      ordered: ordered.length,
    },
    oldestOrderedAt: oldest ? oldest.toISOString() : null,
  };
}

export async function placeOrders(
  items: OrderItemInput[],
  userId: string,
): Promise<{ ordered: number; message: string }> {
  const skus = items.map((i) => i.partId);
  if ((await findPartsByIds(skus)).length !== skus.length)
    throw new AppError("NOT_FOUND", 404, "Part not found.");
  const ordered = await withTransaction(async (session) => {
    let count = 0;
    for (const { partId, qty } of items) {
      if (await orderOpenReorder(partId, qty, session)) count += 1;
      else if (!(await hasOrderedReorder(partId, session))) {
        await insertOrderedReorder(
          { sku: partId, qty, requested_by: userId },
          session,
        );
        count += 1;
      }
    }
    return count;
  });
  logger.info({ event: "orders.placed", count: ordered, userId }, "orders.placed");
  const noun = ordered === 1 ? "part" : "parts";
  return { ordered, message: `${ordered} ${noun} marked as ordered.` };
}
