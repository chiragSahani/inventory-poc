import { findPartsByIds } from "../repositories/part.repository.js";
import type { PurchaseOrderViewDto } from "../types/purchase-order.types.js";
import { AppError } from "../util/app-error.js";
import { placeOrders } from "./low-stock.service.js";
import { createDraft } from "./purchase-order-flow.service.js";

export interface LowStockPoItem {
  partId: string;
  qty: number;
  supplierId?: string;
}

/**
 * Low stock to purchase orders: one draft per vendor, with the part's last cost and GST filled in.
 * A part with no vendor needs one picked. The parts also move to the Ordered tab on Low stock.
 */
export async function createFromLowStock(items: LowStockPoItem[], userId: string): Promise<PurchaseOrderViewDto[]> {
  const parts = await findPartsByIds(items.map((i) => i.partId));
  const byId = new Map(parts.map((p) => [String(p._id), p]));
  const groups = new Map<string, { sku: string; qty: number; rate?: number; gstRate?: 0 | 5 | 12 | 18 | 28 }[]>();
  const missing: string[] = [];
  for (const item of items) {
    const part = byId.get(item.partId);
    if (!part) throw new AppError("NOT_FOUND", 404, "Part not found.");
    const vendor = item.supplierId ?? part.supplier_id?.toString() ?? part.supplier_ids?.[0]?.toString();
    if (!vendor) {
      missing.push(part.name);
      continue;
    }
    const price = part.price ? Number(part.price.toString()) : undefined;
    const line = {
      sku: item.partId,
      qty: item.qty,
      ...(price !== undefined ? { rate: price } : {}),
      ...(part.gst_rate != null ? { gstRate: part.gst_rate as 0 | 5 | 12 | 18 | 28 } : {}),
    };
    groups.set(vendor, [...(groups.get(vendor) ?? []), line]);
  }
  if (missing.length > 0) throw new AppError("VENDOR_NEEDED", 400, `Pick a vendor for: ${missing.join(", ")}.`);
  const orders: PurchaseOrderViewDto[] = [];
  for (const [supplierId, lines] of groups) orders.push(await createDraft({ supplierId, lines }, userId));
  await placeOrders(items.map((i) => ({ partId: i.partId, qty: i.qty })), userId);
  return orders;
}
