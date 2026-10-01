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
}

export interface PartWithStockDto extends PartDto {
  onHand: number;
  avgCost?: number;
}

export interface CreatePartInput {
  sku: string;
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
  price?: string;
  price_source?: string;
  price_at?: Date;
}

export interface PartDetailsSet {
  category?: string;
  machine?: string;
  rack?: string;
  supplier_id?: string;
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
