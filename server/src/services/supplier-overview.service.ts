import { supplierStats, type OrderFacts } from "../lib/supplier-stats.js";
import { poTotals } from "../lib/po-view.js";
import { toSupplierDto } from "../mappers/supplier.mapper.js";
import { InvoiceDraft } from "../models/InvoiceDraft.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { findSupplierById } from "../repositories/supplier.repository.js";
import type { PurchaseOrderViewDto } from "../types/purchase-order.types.js";
import type { SupplierDto, SupplierStats } from "../types/supplier.types.js";
import { AppError } from "../util/app-error.js";
import { toViews } from "./purchase-order-view.service.js";

interface Row {
  _id: string;
  supplier_id: { toString(): string };
  stage: string;
  cancelled_at?: Date;
  ordered_at?: Date;
  expected_on?: Date;
  received_at?: Date;
  lines: { qty: number; rate?: number; gst_rate?: number }[];
}

const facts = (r: Row): OrderFacts => ({
  stage: r.stage,
  cancelled: r.cancelled_at != null,
  orderedAt: r.ordered_at,
  expectedOn: r.expected_on,
  receivedAt: r.received_at,
  value: poTotals(r.lines.map((l) => ({ sku: "", qty: l.qty, rate: l.rate, gstRate: l.gst_rate as 0 })) ).total,
});

/** Stats for a page of vendors, from their purchase orders. */
export async function statsFor(ids: string[]): Promise<Map<string, SupplierStats>> {
  const rows = await PurchaseOrder.find({ supplier_id: { $in: ids } }).lean<Row[]>();
  const now = new Date();
  return new Map(ids.map((id) => [id, supplierStats(rows.filter((r) => r.supplier_id.toString() === id).map(facts), now)]));
}

export interface SupplierOverview {
  supplier: SupplierDto;
  stats: SupplierStats;
  parts: { sku: string; name: string; supplierPartNo?: string; lastCost?: number }[];
  orders: PurchaseOrderViewDto[];
  invoices: { id: string; number: string; type: string; status: string; receivedAt: string }[];
}

export async function supplierOverview(id: string): Promise<SupplierOverview> {
  const doc = await findSupplierById(id);
  if (!doc) throw new AppError("NOT_FOUND", 404, "Supplier not found.");
  const oid = doc._id;
  const [stats, parts, orders, invoices] = await Promise.all([
    statsFor([id]),
    Part.find({ $or: [{ supplier_ids: oid }, { supplier_id: oid }] }, { name: 1, supplier_part_no: 1, price: 1 }).sort({ name: 1 }).limit(200).lean<
      { _id: string; name: string; supplier_part_no?: string; price?: { toString(): string } }[]
    >(),
    PurchaseOrder.find({ supplier_id: oid }).sort({ created_at: -1 }).limit(20),
    InvoiceDraft.find({ supplier_name_lc: doc.name.toLowerCase() }).sort({ created_at: -1 }).limit(20).lean<
      { _id: { toString(): string }; invoice_no: string; kind: string; status: string; created_at: Date }[]
    >(),
  ]);
  return {
    supplier: toSupplierDto(doc),
    stats: stats.get(id) as SupplierStats,
    parts: parts.map((p) => ({
      sku: p._id,
      name: p.name,
      ...(p.supplier_part_no ? { supplierPartNo: p.supplier_part_no } : {}),
      ...(p.price ? { lastCost: Number(p.price.toString()) } : {}),
    })),
    orders: await toViews(orders),
    invoices: invoices.map((i) => ({ id: i._id.toString(), number: i.invoice_no, type: i.kind, status: i.status, receivedAt: i.created_at.toISOString() })),
  };
}
