import type { HydratedDocument } from "mongoose";

import { mailboxConfigured } from "../lib/mailbox/imap.js";
import { logger } from "../lib/logger.js";
import { readerConfigured } from "../lib/ocr/reader.js";
import {
  normaliseSupplierName,
  totalBeforeTax,
} from "../mappers/invoice-draft.mapper.js";
import type { InvoiceDraftDoc } from "../models/InvoiceDraft.js";
import {
  hasLiveDuplicate,
  insertDraft,
} from "../repositories/invoice-draft.repository.js";
import {
  countInvoiceTabs,
  findInvoice,
  findInvoiceFile,
  insertInvoiceFile,
  listInvoices as listInDb,
  listOpenProformas,
  listPartOptions,
  listSupplierNames,
  markReplaced,
  poIdsOf,
  saveLines,
} from "../repositories/invoice.repository.js";
import { findPoById } from "../repositories/purchase-order.repository.js";
import { findPartsByIds } from "../repositories/part.repository.js";
import { findSettingValue } from "../repositories/setting.repository.js";
import type {
  ApplyInput,
  InvoiceDetailDto,
  InvoiceListQuery,
  InvoiceRef,
  InvoiceRowDto,
  InvoiceStatus,
  UploadInput,
} from "../types/invoice.types.js";
import { AppError } from "../util/app-error.js";
import { flagsFor, learnAliases, ordersFor, totalsOf, viewLines } from "./invoice-check.service.js";
import { postInvoice } from "./invoice-posting.service.js";
import { notStagedError } from "./invoice-draft.service.js";

type Draft = HydratedDocument<InvoiceDraftDoc>;

function statusOf(d: Draft): InvoiceStatus {
  if (d.status === "posted") return "added";
  if (d.replaced_by) return "replaced";
  return d.saved_at ? "saved" : "to-review";
}

function toRow(d: Draft): InvoiceRowDto {
  return {
    id: String(d._id),
    supplier: d.supplier_name,
    number: d.invoice_no,
    type: d.kind === "proforma" ? "proforma" : "tax",
    receivedAt: d.created_at.toISOString(),
    items: d.lines.length,
    amount: d.total_before_tax ? Number(d.total_before_tax.toString()) : 0,
    status: statusOf(d),
  };
}

const toRef = (d: Draft): InvoiceRef => ({
  id: String(d._id),
  number: d.invoice_no,
  receivedAt: d.created_at.toISOString(),
});

const notFound = (): AppError => new AppError("NOT_FOUND", 404, "Invoice not found.");

export async function mailboxStatus(): Promise<{ connected: boolean; lastCheckedAt: string | null; configured: boolean; error: string | null }> {
  const value = (await findSettingValue("mailbox")) as
    | { connected?: boolean; last_checked_at?: Date; last_error?: string | null }
    | undefined;
  return {
    configured: mailboxConfigured(),
    error: value?.last_error ?? null,
    connected: value?.connected === true,
    lastCheckedAt: value?.last_checked_at ? new Date(value.last_checked_at).toISOString() : null,
  };
}

export async function listInvoices(query: InvoiceListQuery): Promise<{
  items: InvoiceRowDto[];
  totals: Record<string, number>;
  suppliers: string[];
  mailbox: { connected: boolean; lastCheckedAt: string | null; configured: boolean; error: string | null };
}> {
  const supplierLc = query.supplier ? normaliseSupplierName(query.supplier) : undefined;
  const [docs, totals, suppliers, mailbox] = await Promise.all([
    listInDb(query, supplierLc),
    countInvoiceTabs(),
    listSupplierNames(),
    mailboxStatus(),
  ]);
  return { items: docs.map(toRow), totals, suppliers, mailbox };
}

export async function getInvoice(id: string): Promise<InvoiceDetailDto> {
  const d = await findInvoice(id);
  if (!d) throw notFound();
  const [replacedBy, proformas] = await Promise.all([
    d.replaced_by ? findInvoice(d.replaced_by) : null,
    d.kind !== "proforma" && d.status === "staged" ? listOpenProformas(d.supplier_name_lc) : [],
  ]);
  const file = d.file_id ? await findInvoiceFile(String(d.file_id)) : null;
  const plain = d.lines.map((l) => ({
    description: l.description,
    partId: l.sku ?? null,
    qty: l.qty,
    rate: l.rate ? Number(l.rate.toString()) : null,
    hsn: l.hsn ?? null,
    gstRate: l.gst_rate ?? null,
    confidence: l.confidence ?? null,
  }));
  const lines = await viewLines(plain);
  return {
    ...toRow(d),
    lines,
    totals: totalsOf(lines),
    poIds: poIdsOf(d),
    orders: d.status === "staged" || poIdsOf(d).length > 0 ? await ordersFor(d.supplier_name_lc, poIdsOf(d)) : [],
    flags: d.status === "staged" ? await flagsFor(String(d._id), plain, poIdsOf(d)) : [],
    file: file ? { type: file.type } : null,
    autoRead: d.auto_read ? { at: d.auto_read.at.toISOString(), lines: d.auto_read.lines ?? 0, error: d.auto_read.error ?? null } : null,
    canRead: readerConfigured(),
    replacedBy: replacedBy ? toRef(replacedBy) : null,
    proformas: proformas.map(toRef),
  };
}

export async function getInvoiceFile(id: string): Promise<{ data: Buffer; type: string }> {
  const d = await findInvoice(id);
  const file = d?.file_id ? await findInvoiceFile(String(d.file_id)) : null;
  if (!file) throw new AppError("NOT_FOUND", 404, "The original file isn't available.");
  return { data: file.data, type: file.type };
}

async function assertPartsExist(input: ApplyInput): Promise<void> {
  const ids = [...new Set(input.lines.flatMap((l) => (l.partId ? [l.partId] : [])))];
  if (ids.length > 0 && (await findPartsByIds(ids)).length !== ids.length)
    throw new AppError("NOT_FOUND", 404, "Part not found.");
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

export async function applyInvoice(
  id: string,
  input: ApplyInput,
  userId: string,
): Promise<{ invoice: InvoiceDetailDto; message: string }> {
  const draft = await findInvoice(id);
  if (!draft) throw notFound();
  if (draft.status !== "staged" || draft.replaced_by) throw notStagedError(draft.invoice_no, draft.status);
  const tax = draft.kind !== "proforma";
  if (tax && input.lines.some((l) => !l.partId))
    throw new AppError("UNMATCHED_LINES", 409, "Pick a part for every line first.");
  await assertPartsExist(input);

  const lines = input.lines.map((l) => ({
    description: l.description,
    sku: l.partId,
    qty: l.qty,
    rate: l.rate == null ? null : l.rate.toFixed(2),
    ...(l.hsn ? { hsn: l.hsn } : {}),
    ...(l.gstRate != null ? { gst_rate: l.gstRate } : {}),
    ...(l.confidence != null && l.partId ? { confidence: l.confidence } : {}),
  }));
  for (const po of input.poIds ?? [])
    if (!(await findPoById(po, { supplierId: null }))) throw new AppError("NOT_FOUND", 404, `Purchase order ${po} not found.`);
  const total = totalBeforeTax(input.lines).toFixed(2);
  void learnAliases(input.lines).catch(() => undefined);
  if (!(await saveLines(id, lines, total, tax ? undefined : new Date(), input.poIds)))
    throw notStagedError(draft.invoice_no, draft.status);

  if (!tax) {
    logger.info({ event: "invoice.proforma_saved", id }, "invoice.proforma_saved");
    return { invoice: await getInvoice(id), message: `Proforma ${draft.invoice_no} saved.` };
  }
  await postInvoice({ id, userId });
  if (input.replaces && !(await markReplaced(input.replaces, id)))
    logger.warn({ event: "invoice.replace_skipped", id }, "invoice.replace_skipped");
  return {
    invoice: await getInvoice(id),
    message: `${plural(input.lines.length, "item")} added to stock.`,
  };
}

export async function uploadInvoice(
  input: UploadInput,
): Promise<{ id: string; message: string }> {
  const supplier = input.supplier.trim();
  const lc = normaliseSupplierName(supplier);
  if (await hasLiveDuplicate(lc, input.invoiceNo))
    throw new AppError(
      "INVOICE_DUPLICATE",
      409,
      `Invoice ${input.invoiceNo} from ${supplier} is already here.`,
    );
  const fileId = await insertInvoiceFile({
    data: input.file.buffer,
    type: input.file.type,
    name: input.file.name,
  });
  const draft = await insertDraft({
    supplier_name: supplier,
    supplier_name_lc: lc,
    invoice_no: input.invoiceNo,
    lines: [],
    total_before_tax: "0.00",
    received_from: input.source ?? "upload",
    status: "staged",
    kind: input.type,
    file_id: fileId,
  });
  logger.info({ event: "invoice.uploaded", id: String(draft._id) }, "invoice.uploaded");
  return {
    id: String(draft._id),
    message: `Invoice ${input.invoiceNo} uploaded. Add its lines to finish.`,
  };
}

export async function partOptions(): Promise<{ id: string; name: string; partNo: string | null }[]> {
  return (await listPartOptions()).map((p) => ({ id: p._id, name: p.name, partNo: p.part_no ?? null }));
}
