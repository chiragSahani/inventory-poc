import { queryOptions } from "@tanstack/react-query";
import { getJson, sendJson } from "./http";
import type { List } from "./dashboard";
import { formatNumber } from "./format";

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
export const requestReorder = (sku: string): Promise<Reorder> => sendJson<Reorder>("/api/reorders", "POST", { sku });

export const setReorderStatus = (id: string, status: "ordered" | "dismissed"): Promise<Reorder> =>
  sendJson<Reorder>(`/api/reorders/${encodeURIComponent(id)}`, "PATCH", { status });

// Plain text, one line per part, ready to paste into WhatsApp.
export function reorderText(items: Reorder[]): string {
  const lines = items.map((r) => {
    const note = r.note ? `, ${r.note}` : "";
    return `- ${formatNumber(r.qty)} × ${r.partName} (${r.sku})${note}`;
  });
  return [`To order (${items.length}):`, ...lines].join("\n");
}
