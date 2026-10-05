import { isObjectIdOrHexString, type HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { InvoiceDraft, type InvoiceDraftDoc } from "../models/InvoiceDraft.js";
import { InvoiceFile, type InvoiceFileDoc } from "../models/InvoiceFile.js";
import { Part } from "../models/Part.js";
import type { DraftLineInsert } from "../types/invoice-draft.types.js";
import type { InvoiceListQuery } from "../types/invoice.types.js";
import { escapeRegex } from "../util/regex.util.js";

type Draft = HydratedDocument<InvoiceDraftDoc>;

const VISIBLE = { status: { $in: ["staged", "posted"] } };
const TAX = { kind: { $in: ["tax", "unknown"] } };
const PROFORMA = { kind: "proforma" };
const TO_REVIEW = { status: "staged", saved_at: null, replaced_by: null };

function filterOf(query: InvoiceListQuery, supplierLc?: string): Record<string, unknown> {
  const and: Record<string, unknown>[] = [VISIBLE];
  if (query.status === "to-review") and.push(TO_REVIEW);
  if (query.type === "tax") and.push(TAX);
  if (query.type === "proforma") and.push(PROFORMA);
  if (supplierLc) and.push({ supplier_name_lc: supplierLc });
  if (query.po) and.push({ $or: [{ po_ids: query.po }, { po_id: query.po }] });
  const created: Record<string, Date> = {};
  if (query.from) created.$gte = new Date(`${query.from}T00:00:00.000Z`);
  if (query.to) created.$lt = new Date(new Date(`${query.to}T00:00:00.000Z`).getTime() + 86_400_000);
  if (query.from || query.to) and.push({ created_at: created });
  if (query.q) {
    const re = new RegExp(escapeRegex(query.q), "i");
    and.push({ $or: [{ supplier_name: re }, { invoice_no: re }] });
  }
  return { $and: and };
}

export async function listInvoices(query: InvoiceListQuery, supplierLc?: string): Promise<Draft[]> {
  return InvoiceDraft.find(filterOf(query, supplierLc)).sort({ created_at: -1, _id: -1 }).limit(200);
}

export async function countInvoiceTabs(): Promise<Record<string, number>> {
  const count = (extra: Record<string, unknown>): Promise<number> =>
    InvoiceDraft.countDocuments({ $and: [VISIBLE, extra] });
  const [toReview, tax, proforma, all] = await Promise.all([
    count(TO_REVIEW),
    count(TAX),
    count(PROFORMA),
    count({}),
  ]);
  return { "to-review": toReview, tax, proforma, all };
}

export async function listSupplierNames(): Promise<string[]> {
  const names: unknown[] = await InvoiceDraft.distinct("supplier_name", VISIBLE);
  return names.map(String).sort((a, b) => a.localeCompare(b));
}

export async function findInvoice(id: string, session?: DbSession): Promise<Draft | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return InvoiceDraft.findById(id).session(session ?? null);
}

export async function listOpenProformas(supplierLc: string): Promise<Draft[]> {
  return InvoiceDraft.find({ ...PROFORMA, supplier_name_lc: supplierLc, status: "staged", replaced_by: null }).sort({
    created_at: -1,
  });
}

export async function saveLines(
  id: string,
  lines: DraftLineInsert[],
  total: string,
  savedAt?: Date,
  poIds?: string[],
): Promise<Draft | null> {
  const set: Record<string, unknown> = { lines, total_before_tax: total };
  if (savedAt) set.saved_at = savedAt;
  if (poIds && poIds.length > 0) Object.assign(set, { po_ids: poIds, po_id: poIds[0] });
  const update = poIds && poIds.length === 0 ? { $set: set, $unset: { po_id: 1, po_ids: 1 } } : { $set: set };
  return InvoiceDraft.findOneAndUpdate({ _id: id, status: "staged", replaced_by: null }, update, { new: true });
}

export async function markReplaced(proformaId: string, taxId: string): Promise<boolean> {
  if (!isObjectIdOrHexString(proformaId)) return false;
  const res = await InvoiceDraft.updateOne(
    { _id: proformaId, ...PROFORMA, status: "staged", replaced_by: null },
    { $set: { replaced_by: taxId } },
  );
  return res.modifiedCount === 1;
}

export async function insertInvoiceFile(file: { data: Buffer; type: string; name: string }): Promise<string> {
  const doc = await InvoiceFile.create({ ...file, size: file.data.length });
  return String(doc._id);
}

export async function findInvoiceFile(id: string): Promise<HydratedDocument<InvoiceFileDoc> | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return InvoiceFile.findById(id);
}

export async function listPartOptions(): Promise<{ _id: string; name: string; part_no?: string | null }[]> {
  return Part.find({}, { name: 1, part_no: 1 }).sort({ name: 1 }).lean();
}

/** Another invoice with this number from this supplier that is already staged or posted. */
export async function hasOtherWithNumber(supplierLc: string, invoiceNo: string, id: string): Promise<boolean> {
  const found = await InvoiceDraft.exists({
    supplier_name_lc: supplierLc,
    invoice_no: invoiceNo,
    status: { $in: ["staged", "posted"] },
    _id: { $ne: id },
  });
  return found !== null;
}

/** The orders an invoice covers: the list, or the one older records have. */
export function poIdsOf(d: { po_ids?: string[] | null; po_id?: string | null }): string[] {
  if (d.po_ids && d.po_ids.length > 0) return d.po_ids;
  return d.po_id ? [d.po_id] : [];
}

/** Stores what the reader found, or why it found nothing. Lines are only touched when some were read. */
export async function saveReadResult(
  id: string,
  result: { lines?: DraftLineInsert[]; total?: string; gstin?: string; at: Date; count: number; error?: string },
): Promise<Draft | null> {
  const set: Record<string, unknown> = { auto_read: { at: result.at, lines: result.count, ...(result.error ? { error: result.error } : {}) } };
  if (result.lines) Object.assign(set, { lines: result.lines, total_before_tax: result.total });
  if (result.gstin) set.gstin = result.gstin;
  return InvoiceDraft.findOneAndUpdate({ _id: id, status: "staged", replaced_by: null }, { $set: set }, { new: true });
}
