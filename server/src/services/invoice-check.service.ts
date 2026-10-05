import { invoiceFlags, lineAmounts, sumAmounts, type InvoiceFlag } from "../lib/invoice-flags.js";
import { suggestPart, type Suggestion } from "../lib/invoice-match.js";
import { poTotals } from "../lib/po-view.js";
import { toDateOnly } from "../mappers/purchase-order.mapper.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { Supplier } from "../models/Supplier.js";
import { findInvoice, hasOtherWithNumber, listPartOptions } from "../repositories/invoice.repository.js";
import { findPartsByIds } from "../repositories/part.repository.js";
import { findPoById } from "../repositories/purchase-order.repository.js";
import type { InvoiceLineDto, InvoiceLineView, OpenOrderRef } from "../types/invoice.types.js";
import { AppError } from "../util/app-error.js";
import { escapeRegex } from "../util/regex.util.js";

const ANY = { supplierId: null };

export async function suggestParts(descriptions: string[]): Promise<(Suggestion | null)[]> {
  const parts = (await listPartOptions()).map((p) => ({ id: p._id, name: p.name, partNo: p.part_no ?? null }));
  return descriptions.map((d) => suggestPart(d, parts));
}

/** Orders to this supplier an invoice could belong to: the open ones, plus the one it is linked to. */
export async function ordersFor(supplierNameLc: string, linked: string | null): Promise<OpenOrderRef[]> {
  const suppliers = await Supplier.find({ name: new RegExp(`^${escapeRegex(supplierNameLc)}$`, "i") }, { _id: 1 }).lean<{ _id: unknown }[]>();
  const docs = await PurchaseOrder.find({
    $or: [
      { supplier_id: { $in: suppliers.map((s) => s._id) }, stage: { $in: ["ordered", "transit"] }, cancelled_at: null },
      ...(linked ? [{ _id: linked }] : []),
    ],
  })
    .sort({ created_at: -1 })
    .limit(30);
  return docs.map((o) => ({
    id: String(o._id),
    status: o.cancelled_at ? "cancelled" : o.stage,
    ...(o.expected_on ? { expectedOn: toDateOnly(o.expected_on) } : {}),
    total: poTotals(o.lines.map((l) => ({ sku: l.sku, qty: l.qty, rate: l.rate ?? undefined, gstRate: l.gst_rate as 0 | undefined }))).total,
  }));
}

export async function flagsFor(
  invoiceId: string,
  lines: InvoiceLineDto[],
  poId: string | null,
): Promise<InvoiceFlag[]> {
  const d = await findInvoice(invoiceId);
  if (!d) throw new AppError("NOT_FOUND", 404, "Invoice not found.");
  const ids = [...new Set(lines.flatMap((l) => (l.partId ? [l.partId] : [])))];
  const [parts, po, duplicate] = await Promise.all([
    findPartsByIds(ids),
    poId ? findPoById(poId, ANY) : null,
    d.kind === "proforma" ? false : hasOtherWithNumber(d.supplier_name_lc, d.invoice_no, invoiceId),
  ]);
  if (poId && !po) throw new AppError("NOT_FOUND", 404, `Purchase order ${poId} not found.`);
  return invoiceFlags({
    lines,
    poLines: po?.lines.map((l) => ({ sku: l.sku, qty: l.qty })),
    lastCost: new Map(parts.flatMap((p) => (p.price ? [[String(p._id), Number(p.price.toString())] as [string, number]] : []))),
    duplicate,
    names: new Map(parts.map((p) => [String(p._id), p.name])),
  });
}

/** The lines as the review screen shows them: amounts worked out, and a guess for any line with no part. */
export async function viewLines(lines: InvoiceLineDto[]): Promise<InvoiceLineView[]> {
  const open = lines.map((l, i) => (l.partId ? -1 : i)).filter((i) => i >= 0);
  const guesses = open.length > 0 ? await suggestParts(open.map((i) => lines[i].description)) : [];
  return lines.map((l, i) => {
    const a = lineAmounts({ qty: l.qty, rate: l.rate, gstRate: l.gstRate ?? null });
    const g = guesses[open.indexOf(i)] ?? null;
    return { ...l, ...a, suggestion: g };
  });
}

export const totalsOf = (lines: InvoiceLineView[]): { taxable: number; gst: number; total: number } => sumAmounts(lines);

export async function partNamesOf(ids: string[]): Promise<Map<string, string>> {
  return new Map((await findPartsByIds(ids)).map((p) => [String(p._id), p.name]));
}

