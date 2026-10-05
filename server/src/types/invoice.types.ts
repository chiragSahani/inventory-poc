export type InvoiceType = "tax" | "proforma";
export type InvoiceStatus = "to-review" | "added" | "replaced" | "saved";

export interface InvoiceListQuery {
  status?: "to-review";
  type?: InvoiceType;
  supplier?: string;
  from?: string;
  to?: string;
  q?: string;
  po?: string;
}

export interface InvoiceRowDto {
  id: string;
  supplier: string;
  number: string;
  type: InvoiceType;
  receivedAt: string;
  items: number;
  amount: number;
  status: InvoiceStatus;
}

export interface InvoiceLineDto {
  description: string;
  partId: string | null;
  qty: number;
  rate: number | null;
  hsn?: string | null;
  gstRate?: number | null;
  confidence?: number | null;
}

export interface InvoiceLineView extends InvoiceLineDto {
  taxable: number;
  gst: number;
  total: number;
  /** A guess for a line that has no part yet. */
  suggestion: { partId: string; name: string; confidence: number } | null;
}

export interface OpenOrderRef {
  id: string;
  status: string;
  expectedOn?: string;
  total: number;
}

export interface InvoiceRef {
  id: string;
  number: string;
  receivedAt: string;
}

export interface InvoiceDetailDto extends InvoiceRowDto {
  lines: InvoiceLineView[];
  totals: { taxable: number; gst: number; total: number };
  poIds: string[];
  /** Orders to this supplier that this invoice could belong to (and the one it is linked to). */
  orders: OpenOrderRef[];
  flags: { kind: string; line?: number; message: string }[];
  file: { type: string } | null;
  /** What the reader did with the file, if it tried. `canRead` says whether the server has a reader at all. */
  autoRead: { at: string; lines: number; error: string | null } | null;
  canRead: boolean;
  replacedBy: InvoiceRef | null;
  proformas: InvoiceRef[];
}

export interface ApplyInput {
  lines: InvoiceLineDto[];
  replaces?: string;
  poIds?: string[];
}

export interface UploadInput {
  supplier: string;
  invoiceNo: string;
  type: InvoiceType;
  file: { buffer: Buffer; type: string; name: string };
  /** Where it came from; defaults to a person uploading it. */
  source?: "upload" | "mailbox";
}
