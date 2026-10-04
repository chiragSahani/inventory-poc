import { queryOptions } from "@tanstack/react-query";
import { getJson, sendJson } from "./http";
import { formatNumber } from "./format";

export type LowStockTab = "to-order" | "ordered";

export interface LowStockItem {
  partId: string;
  name: string;
  partNo?: string;
  onHand: number;
  reorderAt: number;
  suggestedQty: number;
  supplierId?: string;
  supplierName?: string;
  price?: number;
  orderedQty?: number;
  orderedAt?: string;
}

export interface LowStockList {
  items: LowStockItem[];
  totals: { out: number; low: number; toOrder: number; ordered: number };
  oldestOrderedAt: string | null;
}

export const LOW_STOCK_KEY = ["low-stock"] as const;

export const lowStockOptions = (status: LowStockTab) =>
  queryOptions({
    queryKey: [...LOW_STOCK_KEY, status],
    queryFn: () => getJson<LowStockList>(`/api/low-stock?status=${status}`),
  });

export const placeOrders = (items: { partId: string; qty: number }[]): Promise<{ ordered: number; message: string }> =>
  sendJson("/api/orders", "POST", { items });

// A whole number of at least 1 from what was typed, else the suggestion.
export function orderQty(typed: string | undefined, suggested: number): number {
  const n = Number(typed);
  return typed !== undefined && Number.isInteger(n) && n >= 1 ? n : suggested;
}

// Plain text for WhatsApp or an email: a title, then one numbered line per part with its part number below.
export function orderMessage(lines: { name: string; partNo: string; qty: number }[]): string {
  const body = lines.map((l, i) => `${i + 1}. ${l.name} × ${formatNumber(l.qty)}\n   ${l.partNo}`);
  return [`Accretion Industries – parts to order (${lines.length})`, "", ...body].join("\n");
}
