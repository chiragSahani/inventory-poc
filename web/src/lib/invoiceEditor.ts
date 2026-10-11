import { canSeeMoney } from "./auth";
import type { InvoiceLine, InvoiceLineView, Suggestion } from "./invoices";

export interface LineDraft {
  key: number;
  description: string;
  partId: string;
  qty: string;
  rate: string;
  hsn: string;
  gstRate: string;
  /** Kept when the person accepted a guess; cleared when they pick a part themselves. */
  confidence: number | null;
  suggestion: Suggestion | null;
}

export type LineErrors = Partial<Record<"description" | "partId" | "qty" | "rate" | "hsn", string>>;

let nextKey = 0;

export const newLineDraft = (l?: InvoiceLineView): LineDraft => ({
  key: (nextKey += 1),
  description: l?.description ?? "",
  partId: l?.partId ?? "",
  qty: l ? String(l.qty) : "",
  rate: l?.rate == null ? "" : String(l.rate),
  hsn: l?.hsn ?? "",
  gstRate: l?.gstRate == null ? "" : String(l.gstRate),
  confidence: l?.partId ? (l.confidence ?? null) : null,
  suggestion: l?.suggestion ?? null,
});

export function checkLine(d: LineDraft, needsPart: boolean): LineErrors {
  const e: LineErrors = {};
  if (!d.description.trim()) e.description = "Describe the line, as on the invoice.";
  if (needsPart && !d.partId) e.partId = "Pick the part this line is for.";
  const qty = Number(d.qty);
  if (!Number.isInteger(qty) || qty < 1) e.qty = "Enter a whole number, 1 or more.";
  const rate = Number(d.rate);
  if (d.rate.trim() && (!(rate > 0) || Number(rate.toFixed(2)) !== rate)) e.rate = "Enter the rate in rupees, like 250 or 249.50.";
  if (d.hsn.trim() && !/^\d{4,8}$/.test(d.hsn.trim())) e.hsn = "HSN code is 4 to 8 digits.";
  return e;
}

// Empty extras are left out, so a plain line is sent as it always was.
export const toInvoiceLine = (d: LineDraft): InvoiceLine => ({
  description: d.description.trim(),
  partId: d.partId || null,
  qty: Number(d.qty),
  rate: canSeeMoney() && d.rate.trim() ? Number(d.rate) : null,
  ...(d.hsn.trim() ? { hsn: d.hsn.trim() } : {}),
  ...(canSeeMoney() && d.gstRate ? { gstRate: Number(d.gstRate) } : {}),
  ...(d.partId && d.confidence !== null ? { confidence: d.confidence } : {}),
});

const paise = (n: number): number => Math.round(n * 100) / 100;

/** Taxable value, GST and total for a line as typed; zero until the quantity is valid. */
export function draftAmounts(d: LineDraft): { taxable: number; gst: number; total: number } {
  const qty = Number(d.qty);
  const rate = Number(d.rate);
  const taxable = Number.isInteger(qty) && qty > 0 && rate > 0 ? paise(qty * rate) : 0;
  const gst = paise((taxable * Number(d.gstRate || 0)) / 100);
  return { taxable, gst, total: paise(taxable + gst) };
}

export function sumDrafts(drafts: LineDraft[]): { taxable: number; gst: number; total: number } {
  const all = drafts.map(draftAmounts);
  return { taxable: paise(all.reduce((a, x) => a + x.taxable, 0)), gst: paise(all.reduce((a, x) => a + x.gst, 0)), total: paise(all.reduce((a, x) => a + x.total, 0)) };
}

/** The lines that can be checked against the order and last cost: a part and a whole quantity. */
export const isCheckable = (d: LineDraft): boolean =>
  Boolean(d.partId) && Number.isInteger(Number(d.qty)) && Number(d.qty) > 0 && !checkLine(d, false).rate;

export const checkable = (drafts: LineDraft[]): InvoiceLine[] => drafts.filter(isCheckable).map(toInvoiceLine);
