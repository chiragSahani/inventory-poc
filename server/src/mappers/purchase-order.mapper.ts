import type { HydratedDocument } from "mongoose";

import type { PurchaseOrderDoc } from "../models/PurchaseOrder.js";
import type {
  PoLine,
  PurchaseOrderDto,
} from "../types/purchase-order.types.js";

export function formatPoId(seq: number): string {
  return `PO-${String(seq).padStart(3, "0")}`;
}

export function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function parseDateOnly(s: string): Date {
  return new Date(`${s}T00:00:00.000Z`);
}

export function buildSummary(
  lines: PoLine[],
  names: ReadonlyMap<string, string>,
): string {
  return lines.map((l) => `${l.qty} × ${names.get(l.sku) ?? l.sku}`).join(", ");
}

export function toPurchaseOrderDto(
  doc: HydratedDocument<PurchaseOrderDoc>,
): PurchaseOrderDto {
  const obj = doc.toObject();
  const dto: PurchaseOrderDto = {
    id: String(obj._id),
    supplierId: obj.supplier_id?.toString() ?? null,
    lines: obj.lines.map((l) => ({
      sku: l.sku,
      qty: l.qty,
      ...(l.rate != null ? { rate: l.rate } : {}),
      ...(l.gst_rate != null ? { gstRate: l.gst_rate as 0 | 5 | 12 | 18 | 28 } : {}),
    })),
    summary: obj.summary ?? "",
    stage: obj.stage,
    held: obj.held,
    cantSupply: obj.cant_supply,
    createdBy: obj.created_by?.toString() ?? "",
    createdAt: obj.created_at.toISOString(),
  };
  if (obj.approved_by != null) dto.approvedBy = obj.approved_by.toString();
  if (obj.ordered_at != null) dto.orderedAt = obj.ordered_at.toISOString();
  if (obj.confirmed_at != null)
    dto.confirmedAt = obj.confirmed_at.toISOString();
  if (obj.dispatched_at != null)
    dto.dispatchedAt = obj.dispatched_at.toISOString();
  if (obj.expected_on != null) dto.expectedOn = toDateOnly(obj.expected_on);
  if (obj.received_at != null) dto.receivedAt = obj.received_at.toISOString();
  if (obj.cancelled_at != null) dto.cancelledAt = obj.cancelled_at.toISOString();
  if (obj.notes != null) dto.notes = obj.notes;
  return dto;
}
