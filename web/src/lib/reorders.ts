import { queryOptions } from "@tanstack/react-query";
import { getJson, sendJson } from "./http";
import type { List } from "./dashboard";

export type ReorderStatus = "open" | "ordered" | "dismissed" | "received";

export interface Reorder {
  id: string;
  sku: string;
  partName: string;
  qty: number;
  note?: string;
  status: ReorderStatus;
  requestedBy: string;
  requestedByName: string;
  onHand: number;
  reorderAt: number | null;
  createdAt: string;
  updatedAt: string;
}

// Where "Request reorder" has got to for the part on screen.
export type ReorderState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "sent"; qty: number }
  | { kind: "error"; message: string };

export const REORDERS_KEY = ["reorders"] as const;

export const reordersOptions = (status: ReorderStatus) =>
  queryOptions({
    queryKey: [...REORDERS_KEY, status],
    queryFn: () => getJson<List<Reorder>>(`/api/reorders?status=${status}`),
  });

// Tells the owner. If the part already has an open request, the server returns that one.
export const requestReorder = (sku: string, qty?: number): Promise<Reorder> =>
  sendJson<Reorder>("/api/reorders", "POST", qty ? { sku, qty } : { sku });

export const setReorderStatus = (id: string, status: "ordered" | "dismissed"): Promise<Reorder> =>
  sendJson<Reorder>(`/api/reorders/${encodeURIComponent(id)}`, "PATCH", { status });
