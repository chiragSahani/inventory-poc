import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { getJson, sendJson } from "./http";

export interface Summary {
  pendingRequests: number;
  oldestPendingAt: string | null;
  lowStock: number;
  outOfStock: number;
  parts: number;
  categories: number;
  labelsToPrint: number;
  newPartsForLabels: number;
}

export interface List<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface PendingRequest {
  id: string;
  sku: string;
  partName: string;
  mechanic: string;
  qty: number;
  createdAt: string;
  approvedBy: ("manager" | "admin")[];
}

export interface LowStockPart {
  sku: string;
  name: string;
  onHand: number;
  reorderAt: number;
}

export interface Movement {
  id: string;
  kind: "issued" | "received";
  sku: string;
  partName: string;
  who: string;
  qty: number;
  at: string;
}

export interface InboxInvoice {
  id: string;
  supplier: string;
  number: string;
  at: string;
  kind: "tax" | "proforma" | "unknown";
}

export type DecisionOutcome =
  | "waiting"
  | "approved"
  | "rejected"
  | "already_voted"
  | "already_decided"
  | "held_back";

export interface Decision {
  id: string;
  status: "pending" | "approved" | "rejected";
  outcome: DecisionOutcome;
  message: string;
}

export const DASHBOARD_KEY = ["dashboard"] as const;
const POLL_MS = 60_000;

// Refetches on window focus (the client default) and every minute. The previous data stays on
// screen while a refetch runs, so the layout does not jump.
const live = { refetchInterval: POLL_MS, placeholderData: keepPreviousData } as const;

export const summaryOptions = () =>
  queryOptions({
    queryKey: [...DASHBOARD_KEY, "summary"],
    queryFn: () => getJson<Summary>("/api/dashboard/summary"),
    ...live,
  });

export const pendingRequestsOptions = () =>
  queryOptions({
    queryKey: [...DASHBOARD_KEY, "requests"],
    queryFn: () => getJson<List<PendingRequest>>("/api/requests?status=pending&limit=4"),
    ...live,
  });

export const lowStockOptions = () =>
  queryOptions({
    queryKey: [...DASHBOARD_KEY, "low-stock"],
    queryFn: () => getJson<List<LowStockPart>>("/api/stock/low?limit=4"),
    ...live,
  });

export const movementsOptions = () =>
  queryOptions({
    queryKey: [...DASHBOARD_KEY, "movements"],
    queryFn: () => getJson<List<Movement>>("/api/movements?limit=3"),
    ...live,
  });

export const inboxOptions = () =>
  queryOptions({
    queryKey: [...DASHBOARD_KEY, "inbox"],
    queryFn: () => getJson<List<InboxInvoice>>("/api/invoices?unread=true&limit=3"),
    ...live,
  });

export const allInvoicesOptions = () =>
  queryOptions({
    queryKey: ["invoices", "all"],
    queryFn: () => getJson<List<InboxInvoice>>("/api/invoices?unread=false&limit=50"),
  });

export const approveRequest = (id: string): Promise<Decision> =>
  sendJson<Decision>(`/api/requests/${encodeURIComponent(id)}/approve`, "POST", {});

export const declineRequest = (id: string, reason?: string): Promise<Decision> =>
  sendJson<Decision>(`/api/requests/${encodeURIComponent(id)}/decline`, "POST", reason ? { reason } : {});

export const undoRequest = (id: string): Promise<{ id: string; message: string }> =>
  sendJson(`/api/requests/${encodeURIComponent(id)}/undo`, "POST", {});
