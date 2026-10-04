export type Criticality = "Vital" | "Essential" | "Desirable";
export type Tracking = "bulk" | "serial";

export interface PartDto {
  sku: string;
  name: string;
  partNo?: string;
  category?: string;
  machine?: string;
  rack?: string;
  leadDays?: number;
  minStock?: number;
  lifeDays?: number;
  criticality?: string;
  tracking?: string;
  price?: number;
  priceSource?: string;
  supplierId?: string;
  supplierIds?: string[];
  printedAt?: string;
}

export interface PartListItemDto extends PartDto {
  onHand: number;
}

export interface PartWithStockDto extends PartDto {
  onHand: number;
  avgCost?: number;
}

export interface CreatePartInput {
  sku?: string;
  name: string;
  partNo?: string;
  category?: string;
  machine?: string;
  rack?: string;
  leadDays?: number;
  minStock?: number;
  lifeDays?: number;
  criticality?: Criticality;
  tracking?: Tracking;
  supplierId?: string;
  supplierIds?: string[];
  openingStock: number;
}

export interface UpdatePartInput {
  name?: string;
  partNo?: string | null;
  category?: string | null;
  machine?: string | null;
  rack?: string | null;
  leadDays?: number | null;
  minStock?: number | null;
  lifeDays?: number | null;
  criticality?: Criticality | null;
  tracking?: Tracking;
  supplierId?: string | null;
  supplierIds?: string[];
  price?: number;
}

export interface PartPatch {
  set: Record<string, unknown>;
  unset: Record<string, 1>;
}

export interface PartInsertDoc {
  _id: string;
  name: string;
  part_no?: string;
  category?: string;
  machine?: string;
  rack?: string;
  lead_days?: number;
  min_stock?: number;
  life_days?: number;
  criticality?: Criticality;
  tracking?: Tracking;
  supplier_id?: string;
  supplier_ids?: string[];
  price?: string;
  price_source?: string;
  price_at?: Date;
}

export interface PartDetailsSet {
  name?: string;
  part_no?: string;
  category?: string;
  machine?: string;
  rack?: string;
  supplier_id?: string;
  supplier_ids?: string[];
  lead_days?: number;
  min_stock?: number;
  life_days?: number;
  criticality?: Criticality;
  tracking?: Tracking;
  price?: string;
  price_source?: string;
  price_at?: Date;
}

export interface PartDetailsUpdate {
  sku: string;
  set: PartDetailsSet;
}

export interface ListPartsQuery {
  page: number;
  limit: number;
}

export type PartFilter = "all" | "unprinted" | "low" | "out";
export type PartSort = "name" | "code" | "category" | "onHand" | "stock" | "label";

export interface PartCounts {
  all: number;
  unprinted: number;
  low: number;
  out: number;
}

export interface PartSearchQuery {
  q?: string;
  vendor?: string;
  ids?: string[];
  filter: PartFilter;
  category?: string;
  sort: PartSort;
  dir: "asc" | "desc";
  page: number;
  limit: number;
}

export interface PartListDto {
  items: PartListItemDto[];
  total: number;
  page: number;
  limit: number;
  counts: PartCounts;
  categories: string[];
}
