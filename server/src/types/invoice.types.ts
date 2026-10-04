export type InvoiceType = "tax" | "proforma";
export type InvoiceStatus = "to-review" | "added" | "replaced" | "saved";

export interface InvoiceListQuery {
  status?: "to-review";
  type?: InvoiceType;
  supplier?: string;
  from?: string;
  to?: string;
  q?: string;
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
}

export interface InvoiceRef {
  id: string;
  number: string;
  receivedAt: string;
}

export interface InvoiceDetailDto extends InvoiceRowDto {
  lines: InvoiceLineDto[];
  file: { type: string } | null;
  replacedBy: InvoiceRef | null;
  proformas: InvoiceRef[];
}

export interface ApplyInput {
  lines: InvoiceLineDto[];
  replaces?: string;
}

export interface UploadInput {
  supplier: string;
  invoiceNo: string;
  type: InvoiceType;
  file: { buffer: Buffer; type: string; name: string };
}
