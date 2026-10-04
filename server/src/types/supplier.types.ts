export interface SupplierDto {
  id: string;
  name: string;
  waPhone?: string;
  gstin?: string;
  leadDays: number;
  blacklisted: boolean;
  blacklistReason?: string;
  partCount?: number;
  createdAt: string;
}

export interface CreateSupplierInput {
  name: string;
  waPhone?: string;
  gstin?: string;
  leadDays?: number;
}

export interface UpdateSupplierInput {
  blacklisted?: boolean;
  blacklistReason?: string;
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
  blacklisted?: boolean;
  blacklist_reason?: string | null;
  blacklisted_at?: Date | null;
  name?: string;
  wa_phone?: string;
  gstin?: string;
  lead_days?: number;
}
