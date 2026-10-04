export interface SupplierDto {
  id: string;
  name: string;
  waPhone?: string;
  gstin?: string;
  contactName?: string;
  email?: string;
  paymentTerms?: string;
  leadDays: number;
  blacklisted: boolean;
  blacklistReason?: string;
  partCount?: number;
  stats?: SupplierStats;
  createdAt: string;
}

export interface CreateSupplierInput {
  contactName?: string;
  email?: string;
  paymentTerms?: string;
  name: string;
  waPhone?: string;
  gstin?: string;
  leadDays?: number;
}

export interface UpdateSupplierInput {
  contactName?: string;
  email?: string;
  paymentTerms?: string;
  blacklisted?: boolean;
  blacklistReason?: string;
  name?: string;
  waPhone?: string;
  gstin?: string;
  leadDays?: number;
}

export interface SupplierInsertDoc {
  contact_name?: string;
  email?: string;
  payment_terms?: string;
  name: string;
  wa_phone?: string;
  gstin?: string;
  lead_days?: number;
}

export interface SupplierSetDoc {
  contact_name?: string;
  email?: string;
  payment_terms?: string;
  blacklisted?: boolean;
  blacklist_reason?: string | null;
  blacklisted_at?: Date | null;
  name?: string;
  wa_phone?: string;
  gstin?: string;
  lead_days?: number;
}

export interface SupplierStats {
  openOrders: number;
  avgLeadDays: number | null;
  onTimePct: number | null;
  spendThisYear: number;
}
