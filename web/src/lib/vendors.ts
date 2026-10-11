import { queryOptions } from "@tanstack/react-query";
import { getJson, sendJson } from "./http";

export interface Vendor {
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
  stats?: VendorStats;
}

export interface VendorStats {
  openOrders: number;
  avgLeadDays: number | null;
  onTimePct: number | null;
  spendThisYear?: number;
}

export interface VendorList {
  items: Vendor[];
  total: number;
}

export interface VendorFields {
  name: string;
  waPhone?: string;
  gstin?: string;
  contactName?: string;
  email?: string;
  paymentTerms?: string;
  leadDays?: number;
}

export const VENDORS_KEY = ["vendors"] as const;

export const vendorsOptions = () =>
  queryOptions({
    queryKey: VENDORS_KEY,
    queryFn: () => getJson<VendorList>("/api/suppliers?page=1&limit=100"),
  });

export const createVendor = (body: VendorFields): Promise<Vendor> => sendJson("/api/suppliers", "POST", body);

export const updateVendor = (
  id: string,
  body: Partial<VendorFields> & { blacklisted?: boolean; blacklistReason?: string },
): Promise<Vendor> => sendJson(`/api/suppliers/${encodeURIComponent(id)}`, "PATCH", body);

export const deleteVendor = async (id: string): Promise<void> => {
  await sendJson(`/api/suppliers/${encodeURIComponent(id)}`, "DELETE", undefined);
};

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PHONE_RE = /^[1-9]\d{7,14}$/;

export interface VendorValues {
  name: string;
  waPhone: string;
  gstin: string;
  contactName: string;
  email: string;
  paymentTerms: string;
  leadDays: number;
}

export type VendorErrors = Partial<Record<"name" | "waPhone" | "gstin" | "email", string>>;

export function validateVendor(v: VendorValues): VendorErrors {
  const errors: VendorErrors = {};
  if (v.name.trim() === "") errors.name = "Enter the vendor's name.";
  const phone = v.waPhone.replace(/\D/g, "");
  if (v.waPhone.trim() !== "" && !PHONE_RE.test(phone)) errors.waPhone = "Enter a valid WhatsApp number with the country code, like 919876543210.";
  if (v.gstin.trim() !== "" && !GSTIN_RE.test(v.gstin.trim().toUpperCase())) errors.gstin = "GSTIN should be 15 characters, like 27ABCDE1234F1Z5.";
  if (v.email.trim() !== "" && !/^\S+@\S+\.\S+$/.test(v.email.trim())) errors.email = "Enter a valid email, like name@company.com.";
  return errors;
}

export function vendorBody(v: VendorValues): VendorFields {
  const phone = v.waPhone.replace(/\D/g, "");
  return {
    name: v.name.trim(),
    ...(phone ? { waPhone: phone } : {}),
    ...(v.gstin.trim() ? { gstin: v.gstin.trim().toUpperCase() } : {}),
    ...(v.contactName.trim() ? { contactName: v.contactName.trim() } : {}),
    ...(v.email.trim() ? { email: v.email.trim() } : {}),
    ...(v.paymentTerms.trim() ? { paymentTerms: v.paymentTerms.trim() } : {}),
    leadDays: v.leadDays,
  };
}

export interface VendorOverview {
  supplier: Vendor;
  stats: VendorStats;
  parts: { sku: string; name: string; supplierPartNo?: string; lastCost?: number }[];
  orders: import("./purchaseOrders").PurchaseOrder[];
  invoices: { id: string; number: string; type: string; status: string; receivedAt: string }[];
}

export const vendorOverviewOptions = (id: string) =>
  queryOptions({
    queryKey: [...VENDORS_KEY, "overview", id],
    queryFn: () => getJson<VendorOverview>(`/api/suppliers/${encodeURIComponent(id)}/overview`),
  });
