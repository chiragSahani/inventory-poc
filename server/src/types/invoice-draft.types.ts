export type DraftStatus = "staged" | "duplicate" | "posted" | "rejected";
export type InvoiceKind = "tax" | "proforma" | "unknown";
export type PostOutcome = "posted" | "already_posted";

export interface DraftLineInput {
  description: string;
  sku?: string | null;
  qty: number;
  rate?: number | null;
}

export interface CreateInvoiceDraftInput {
  supplierName: string;
  gstin?: string;
  invoiceNo: string;
  invoiceDate?: string;
  poId?: string;
  kind?: InvoiceKind;
  lines: DraftLineInput[];
  receivedFrom: string;
}

export interface DraftLineDto {
  description: string;
  sku: string | null;
  qty: number;
  rate: number | null;
}

export interface InvoiceDraftDto {
  id: string;
  supplierName: string;
  gstin?: string;
  invoiceNo: string;
  invoiceDate?: string;
  lines: DraftLineDto[];
  totalBeforeTax: number;
  poId?: string;
  status: DraftStatus;
  receivedFrom: string;
  postedAt?: string;
  createdAt: string;
}

export interface DraftLineInsert {
  description: string;
  sku: string | null;
  qty: number;
  rate: string | null;
  hsn?: string;
  gst_rate?: number;
  confidence?: number;
}

export interface DraftInsertDoc {
  supplier_name: string;
  supplier_name_lc: string;
  gstin?: string;
  invoice_no: string;
  invoice_date?: Date;
  lines: DraftLineInsert[];
  total_before_tax: string;
  po_id?: string;
  received_from: string;
  status: DraftStatus;
  kind: InvoiceKind;
  file_id?: string;
}

export interface CreateDraftResult {
  draft: InvoiceDraftDto;
  message: string;
}

export interface RejectDraftResult {
  draft: InvoiceDraftDto;
  changed: boolean;
  message: string;
}

export interface PostInvoiceInput {
  id: string;
  userId: string;
}

export interface PostInvoiceResult {
  id: string;
  status: DraftStatus;
  outcome: PostOutcome;
  units: number;
  poId?: string;
  message: string;
}

export interface PostingLine {
  sku: string;
  qty: number;
  rate: string | null;
}

export interface ListInvoiceDraftsQuery {
  page: number;
  limit: number;
  status?: DraftStatus;
}
