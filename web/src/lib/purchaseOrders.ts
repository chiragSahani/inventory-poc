import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { fetchBlob, getJson, sendJson } from "./http";
import type { GstRate } from "./parts";

export type PoStatus = "draft" | "sent" | "partly" | "received" | "cancelled";
export type PoTab = PoStatus | "overdue" | "all";

export interface PoLine {
  sku: string;
  name: string;
  qty: number;
  receivedQty: number;
  rate?: number;
  gstRate?: GstRate;
}

export interface PurchaseOrder {
  id: string;
  /** Null on a draft the storekeeper raised; the owner picks the vendor before it is sent. */
  supplierId: string | null;
  supplierName: string;
  status: PoStatus;
  overdue: boolean;
  lines: PoLine[];
  totals?: { subtotal: number; gst: number; total: number };
  expectedOn?: string;
  orderedAt?: string;
  receivedAt?: string;
  notes?: string;
  createdAt: string;
}

export interface PoList {
  items: PurchaseOrder[];
  total: number;
  totals: Record<PoTab, number>;
}

export interface PoFilters {
  tab: PoTab;
  q: string;
  supplier: string;
}

export const PO_KEY = ["purchase-orders"] as const;
export const PO_TABS: PoTab[] = ["all", "draft", "sent", "partly", "received", "cancelled", "overdue"];
export const PO_TAB_LABEL: Record<PoTab, string> = {
  all: "All",
  draft: "Draft",
  sent: "Sent",
  partly: "Partly received",
  received: "Received",
  cancelled: "Cancelled",
  overdue: "Overdue",
};

export function poQuery(f: PoFilters): string {
  const params = new URLSearchParams({ limit: "100" });
  if (f.tab !== "all") params.set("status", f.tab);
  if (f.supplier) params.set("supplierId", f.supplier);
  if (f.q) params.set("q", f.q);
  return params.toString();
}

export const poListOptions = (f: PoFilters) =>
  queryOptions({
    queryKey: [...PO_KEY, "list", f],
    queryFn: () => getJson<PoList>(`/api/purchase-orders?${poQuery(f)}`),
    placeholderData: keepPreviousData,
  });

export const poOptions = (id: string) =>
  queryOptions({
    queryKey: [...PO_KEY, "one", id],
    queryFn: () => getJson<PurchaseOrder>(`/api/purchase-orders/${encodeURIComponent(id)}`),
  });

export interface PoBodyLine {
  sku: string;
  qty: number;
  rate?: number;
  gstRate?: GstRate;
}

export interface PoBody {
  supplierId?: string;
  lines: PoBodyLine[];
  expectedOn?: string | null;
  notes?: string | null;
}

const path = (id: string, action = ""): string => `/api/purchase-orders/${encodeURIComponent(id)}${action}`;

export const createPo = (body: PoBody): Promise<PurchaseOrder> =>
  sendJson("/api/purchase-orders", "POST", body);
export const updatePo = (id: string, body: PoBody): Promise<PurchaseOrder> => sendJson(path(id), "PATCH", body);
export const sendPo = (id: string, expectedOn?: string): Promise<PurchaseOrder> =>
  sendJson(path(id, "/send"), "POST", expectedOn ? { expectedOn } : {});
export const cancelPo = (id: string): Promise<PurchaseOrder> => sendJson(path(id, "/cancel"), "POST", {});
export const closePo = (id: string): Promise<PurchaseOrder> => sendJson(path(id, "/close"), "POST", {});
export const receivePo = (id: string, lines: { sku: string; qty: number }[], key: string): Promise<PurchaseOrder> =>
  sendJson(path(id, "/receive"), "POST", { lines }, { "Idempotency-Key": key });
export const poShareText = (id: string): Promise<{ text: string }> => getJson(path(id, "/share?format=text"));
export const fetchPoPdf = (id: string): Promise<Blob> => fetchBlob(path(id, "/share?format=pdf"));

export interface LowStockPoItem {
  partId: string;
  qty: number;
  supplierId?: string;
}
export const createPosFromLowStock = (items: LowStockPoItem[]): Promise<{ items: PurchaseOrder[] }> =>
  sendJson("/api/purchase-orders/from-low-stock", "POST", { items });

export const STATUS_TONE: Record<PoStatus, "neutral" | "info" | "success" | "warning" | "danger"> = {
  draft: "neutral",
  sent: "info",
  partly: "warning",
  received: "success",
  cancelled: "danger",
};

export const lineTotal = (l: { qty: number; rate?: number; gstRate?: number }): number =>
  Math.round(l.qty * (l.rate ?? 0) * (1 + (l.gstRate ?? 0) / 100) * 100) / 100;

export interface PartOption {
  id: string;
  name: string;
  partNo: string | null;
}

export const partOptionsQuery = () =>
  queryOptions({
    queryKey: ["part-options"],
    queryFn: () => getJson<{ items: PartOption[] }>("/api/purchase-orders/part-options"),
    staleTime: 5 * 60_000,
  });
