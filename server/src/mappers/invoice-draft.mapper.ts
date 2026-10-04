import type { HydratedDocument } from "mongoose";

import type { InvoiceDraftDoc } from "../models/InvoiceDraft.js";
import type {
  CreateInvoiceDraftInput,
  DraftInsertDoc,
  DraftLineInput,
  DraftStatus,
  InvoiceDraftDto,
  PostingLine,
} from "../types/invoice-draft.types.js";
import { parseDateOnly, toDateOnly } from "./purchase-order.mapper.js";

type LineObj = InvoiceDraftDoc["lines"][number];

export function normaliseSupplierName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function totalBeforeTax(lines: DraftLineInput[]): number {
  const paise = lines.reduce(
    (sum, l) => sum + (l.rate == null ? 0 : Math.round(l.rate * 100) * l.qty),
    0,
  );
  return paise / 100;
}

export function toDraftInsertDoc(
  input: CreateInvoiceDraftInput,
  status: DraftStatus,
): DraftInsertDoc {
  const supplierName = input.supplierName.trim();
  return {
    supplier_name: supplierName,
    supplier_name_lc: normaliseSupplierName(supplierName),
    gstin: input.gstin,
    invoice_no: input.invoiceNo.trim(),
    invoice_date: input.invoiceDate
      ? parseDateOnly(input.invoiceDate)
      : undefined,
    lines: input.lines.map((l) => ({
      description: l.description,
      sku: l.sku ?? null,
      qty: l.qty,
      rate: l.rate == null ? null : l.rate.toFixed(2),
    })),
    total_before_tax: totalBeforeTax(input.lines).toFixed(2),
    po_id: input.poId,
    received_from: input.receivedFrom,
    status,
    kind: input.kind ?? "unknown",
  };
}

export function toPostingLines(lines: LineObj[]): PostingLine[] {
  return lines.flatMap((l) =>
    l.sku
      ? [{ sku: l.sku, qty: l.qty, rate: l.rate ? l.rate.toString() : null }]
      : [],
  );
}

export function toInvoiceDraftDto(
  doc: HydratedDocument<InvoiceDraftDoc>,
): InvoiceDraftDto {
  const obj = doc.toObject();
  const dto: InvoiceDraftDto = {
    id: obj._id.toString(),
    supplierName: obj.supplier_name,
    invoiceNo: obj.invoice_no,
    lines: obj.lines.map((l) => ({
      description: l.description,
      sku: l.sku ?? null,
      qty: l.qty,
      rate: l.rate ? Number(l.rate.toString()) : null,
    })),
    totalBeforeTax: obj.total_before_tax
      ? Number(obj.total_before_tax.toString())
      : 0,
    status: obj.status,
    receivedFrom: obj.received_from ?? "",
    createdAt: obj.created_at.toISOString(),
  };
  if (obj.gstin != null) dto.gstin = obj.gstin;
  if (obj.invoice_date != null) dto.invoiceDate = toDateOnly(obj.invoice_date);
  if (obj.po_id != null) dto.poId = obj.po_id;
  if (obj.posted_at != null) dto.postedAt = obj.posted_at.toISOString();
  return dto;
}
