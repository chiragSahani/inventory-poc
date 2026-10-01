export type LabelSize = "thermal" | "a4";
export type LabelFilter = "unprinted" | "all";
export type QrKind = "svg" | "png";

export interface LabelPart {
  sku: string;
  name: string;
  partNo?: string;
  rack?: string;
}

export interface PrintLabelsInput {
  skus?: string[];
  filter?: LabelFilter;
  size: LabelSize;
  markPrinted: boolean;
}

export interface LabelPdf {
  buffer: Buffer;
  filename: string;
}
