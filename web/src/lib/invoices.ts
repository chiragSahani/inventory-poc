import { queryOptions } from "@tanstack/react-query";
import { fetchBlob, getJson, sendForm, sendJson } from "./http";

export type InvoiceTab = "to-review" | "tax" | "proforma" | "all";
export type InvoiceType = "tax" | "proforma";
export type InvoiceStatus = "to-review" | "added" | "replaced" | "saved";
export type Period = "" | "7" | "30" | "90";

export interface InvoiceRow {
  id: string;
  supplier: string;
  number: string;
  type: InvoiceType;
  receivedAt: string;
  items: number;
  amount?: number;
  status: InvoiceStatus;
}

export interface InvoiceList {
  items: InvoiceRow[];
  totals: Record<InvoiceTab, number>;
  suppliers: string[];
  mailbox: { connected: boolean; lastCheckedAt: string | null; configured?: boolean; error?: string | null };
}

export interface InvoiceLine {
  description: string;
  partId: string | null;
  qty: number;
  rate?: number | null;
  hsn?: string | null;
  gstRate?: number | null;
  /** How sure the automatic match was, when it was kept. */
  confidence?: number | null;
}

export interface Suggestion {
  partId: string;
  name: string;
  confidence: number;
}

export interface InvoiceLineView extends InvoiceLine {
  taxable?: number;
  gst?: number;
  total?: number;
  suggestion: Suggestion | null;
}

export interface OpenOrder {
  id: string;
  status: string;
  expectedOn?: string;
  total?: number;
}

export interface InvoiceFlag {
  kind: "qty-vs-po" | "rate-vs-cost" | "duplicate";
  line?: number;
  message: string;
}

export interface InvoiceRef {
  id: string;
  number: string;
  receivedAt: string;
}

export interface InvoiceDetail extends InvoiceRow {
  lines: InvoiceLineView[];
  totals?: { taxable: number; gst: number; total: number };
  poIds: string[];
  orders: OpenOrder[];
  flags: InvoiceFlag[];
  file: { type: string } | null;
  autoRead: { at: string; lines: number; error: string | null } | null;
  canRead: boolean;
  replacedBy: InvoiceRef | null;
  proformas: InvoiceRef[];
}

export interface PartOption {
  id: string;
  name: string;
  partNo: string | null;
}

export interface InvoiceFilters {
  tab: InvoiceTab;
  q: string;
  supplier: string;
  period: Period;
}

export const INVOICES_KEY = ["invoices"] as const;
export const TABS: InvoiceTab[] = ["to-review", "tax", "proforma", "all"];
export const PERIODS: { value: Period; label: string }[] = [
  { value: "", label: "Any time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

const dateOnly = (d: Date): string => d.toISOString().slice(0, 10);

// The tab picks status or type; the period becomes a from date.
export function invoiceQuery(f: InvoiceFilters, now: Date = new Date()): string {
  const params = new URLSearchParams();
  if (f.tab === "to-review") params.set("status", "to-review");
  if (f.tab === "tax" || f.tab === "proforma") params.set("type", f.tab);
  if (f.supplier) params.set("supplier", f.supplier);
  if (f.period) params.set("from", dateOnly(new Date(now.getTime() - Number(f.period) * 86_400_000)));
  if (f.q) params.set("q", f.q);
  return params.toString();
}

export const invoicesOptions = (f: InvoiceFilters) =>
  queryOptions({
    queryKey: [...INVOICES_KEY, "list", f],
    queryFn: () => getJson<InvoiceList>(`/api/invoices?${invoiceQuery(f)}`),
  });

export const invoiceOptions = (id: string) =>
  queryOptions({
    queryKey: [...INVOICES_KEY, "one", id],
    queryFn: () => getJson<InvoiceDetail>(`/api/invoices/${encodeURIComponent(id)}`),
  });

export const partOptionsQuery = () =>
  queryOptions({
    queryKey: [...INVOICES_KEY, "part-options"],
    queryFn: () => getJson<{ items: PartOption[] }>("/api/invoices/part-options"),
    staleTime: 5 * 60_000,
  });

export const invoiceFile = (id: string): Promise<Blob> =>
  fetchBlob(`/api/invoices/${encodeURIComponent(id)}/file`);

export const applyInvoice = (
  id: string,
  body: { lines: InvoiceLine[]; replaces?: string; poIds?: string[] },
): Promise<{ invoice: InvoiceDetail; message: string }> =>
  sendJson(`/api/invoices/${encodeURIComponent(id)}/apply`, "POST", body);

export const readInvoiceFile = (id: string, replace: boolean): Promise<InvoiceDetail> =>
  sendJson(`/api/invoices/${encodeURIComponent(id)}/read`, "POST", { replace });

export const checkInvoice = (id: string, body: { lines: InvoiceLine[]; poIds: string[] }): Promise<{ flags: InvoiceFlag[] }> =>
  sendJson(`/api/invoices/${encodeURIComponent(id)}/check`, "POST", body);

export const suggestParts = (descriptions: string[]): Promise<(Suggestion | null)[]> =>
  sendJson("/api/invoices/suggest", "POST", { descriptions });

export const uploadInvoice = (form: FormData): Promise<{ id: string; message: string }> =>
  sendForm("/api/invoices/upload", form);

export const TYPE_LABEL: Record<InvoiceType, string> = { tax: "Tax invoice", proforma: "Proforma" };

/** The invoices and quotes linked to one purchase order. */
export const poInvoicesOptions = (poId: string) =>
  queryOptions({
    queryKey: [...INVOICES_KEY, "po", poId],
    queryFn: () => getJson<{ items: InvoiceRow[] }>(`/api/invoices?po=${encodeURIComponent(poId)}`),
  });

export interface MailboxCheck {
  mails: number;
  added: number;
  duplicates: number;
  unreadable: number;
  message: string;
}

/** Reads the mailbox now. The server answers with what it found, or says why it couldn't. */
export const checkMailbox = (): Promise<MailboxCheck> => sendJson("/api/invoices/mailbox/check", "POST", {});
