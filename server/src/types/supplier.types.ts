export interface SupplierDto {
  id: string;
  name: string;
  waPhone?: string;
  gstin?: string;
  leadDays: number;
  createdAt: string;
}

export interface CreateSupplierInput {
  name: string;
  waPhone?: string;
  gstin?: string;
  leadDays?: number;
}

export interface UpdateSupplierInput {
  name?: string;
  waPhone?: string;
  gstin?: string;
  leadDays?: number;
}

export interface SupplierInsertDoc {
  name: string;
  wa_phone?: string;
  gstin?: string;
  lead_days?: number;
}

export interface SupplierSetDoc {
  name?: string;
  wa_phone?: string;
  gstin?: string;
  lead_days?: number;
}
