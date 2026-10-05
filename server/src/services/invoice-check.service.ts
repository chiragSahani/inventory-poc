import { invoiceFlags, lineAmounts, sumAmounts, type InvoiceFlag } from "../lib/invoice-flags.js";
import { aliasKey, suggestPart, type Suggestion } from "../lib/invoice-match.js";
import { poTotals } from "../lib/po-view.js";
import { toDateOnly } from "../mappers/purchase-order.mapper.js";
import { PartAlias } from "../models/PartAlias.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { Supplier } from "../models/Supplier.js";
import { findInvoice, hasOtherWithNumber, listPartOptions } from "../repositories/invoice.repository.js";
import { partCost } from "./stock.service.js";
import { findPartsByIds } from "../repositories/part.repository.js";
import { findPoById } from "../repositories/purchase-order.repository.js";
import type { InvoiceLineDto, InvoiceLineView, OpenOrderRef } from "../types/invoice.types.js";
import { AppError } from "../util/app-error.js";
import { escapeRegex } from "../util/regex.util.js";

const ANY = { supplierId: null };

export async function suggestParts(descriptions: string[]): Promise<(Suggestion | null)[]> {
  const parts = (await listPartOptions()).map((p) => ({ id: p._id, name: p.name, partNo: p.part_no ?? null }));
  const rows = await PartAlias.find({ key: { $in: descriptions.map(aliasKey) } }, { key: 1, part_id: 1 }).lean<{ key: string; part_id: string }[]>();
  const aliases = new Map(rows.map((r) => [r.key, r.part_id]));
  return descriptions.map((d) => suggestPart(d, parts, aliases));
}

/** Orders to this supplier an invoice could belong to: the open ones, plus the one it is linked to. */
export async function ordersFor(supplierNameLc: string, linked: string[]): Promise<OpenOrderRef[]> {
  const suppliers = await Supplier.find({ name: new RegExp(`^${escapeRegex(supplierNameLc)}$`, "i") }, { _id: 1 }).lean<{ _id: unknown }[]>();
  const docs = await PurchaseOrder.find({
    $or: [
      { supplier_id: { $in: suppliers.map((s) => s._id) }, stage: { $in: ["ordered", "transit"] }, cancelled_at: null },
      ...(linked.length > 0 ? [{ _id: { $in: linked } }] : []),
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
  poIds: string[],
): Promise<InvoiceFlag[]> {
  const d = await findInvoice(invoiceId);
  if (!d) throw new AppError("NOT_FOUND", 404, "Invoice not found.");
  const ids = [...new Set(lines.flatMap((l) => (l.partId ? [l.partId] : [])))];
  const [parts, pos, duplicate] = await Promise.all([
    findPartsByIds(ids),
    Promise.all(poIds.map((id) => findPoById(id, ANY))),
    d.kind === "proforma" ? false : hasOtherWithNumber(d.supplier_name_lc, d.invoice_no, invoiceId),
  ]);
  const missing = poIds.find((_, i) => !pos[i]);
  if (missing) throw new AppError("NOT_FOUND", 404, `Purchase order ${missing} not found.`);
  // Several orders add up: what the invoice covers is everything ordered across them.
  const ordered = new Map<string, number>();
  for (const po of pos) for (const l of po?.lines ?? []) ordered.set(l.sku, (ordered.get(l.sku) ?? 0) + l.qty);
  return invoiceFlags({
    lines,
    poLines: poIds.length > 0 ? [...ordered].map(([sku, qty]) => ({ sku, qty })) : undefined,
    lastCost: await lastCosts(parts),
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


/** Remembers how each hand-matched line was described, so the same words match next time. */
export async function learnAliases(lines: { description: string; partId: string | null; confidence?: number | null }[]): Promise<void> {
  const mine = lines.filter((l) => l.partId && l.confidence == null && aliasKey(l.description).length >= 4);
  await Promise.all(
    mine.map((l) =>
      PartAlias.updateOne({ key: aliasKey(l.description) }, { $set: { part_id: l.partId }, $inc: { uses: 1 } }, { upsert: true }),
    ),
  );
}

/**
 * What a part last cost, for the rate check: the price on the part if it has one (set by an invoice or by
 * hand), else the average of what has been received at a cost, else the rate on its latest purchase order.
 */
export async function lastCosts(parts: { _id: unknown; price?: { toString(): string } | null }[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const missing: string[] = [];
  for (const p of parts) {
    if (p.price) out.set(String(p._id), Number(p.price.toString()));
    else missing.push(String(p._id));
  }
  for (const sku of missing) {
    const avg = await partCost(sku);
    if (avg !== null) {
      out.set(sku, avg);
      continue;
    }
    const po = await PurchaseOrder.findOne({ lines: { $elemMatch: { sku, rate: { $gt: 0 } } } }, { lines: 1 }).sort({ created_at: -1 }).lean<{ lines: { sku: string; rate?: number }[] }>();
    const rate = po?.lines.find((l) => l.sku === sku)?.rate;
    if (rate) out.set(sku, rate);
  }
  return out;
}
