import { queryOptions } from "@tanstack/react-query";
import { getJson, sendJson } from "./http";
import type { Role } from "./auth";
import type { List } from "./dashboard";

export type Mode = "issue" | "receive";

export interface ScanPart {
  sku: string;
  name: string;
  rack: string | null;
  category: string | null;
  onHand: number;
  reorderAt: number | null;
  tracking?: "bulk" | "serial";
  pendingRequests: { id: string; mechanic: string; qty: number }[];
}

export interface Mechanic {
  id: string;
  name: string;
}

export interface IssueResult {
  id: string;
  status: "pending" | "approved";
  partName: string;
  message: string;
}

export interface ReceiveResult {
  id: string;
  sku: string;
  onHand: number;
}

export interface MyMovement {
  id: string;
  kind: "issued" | "received";
  pending: boolean;
  sku: string;
  partName: string;
  who: string;
  qty: number;
  at: string;
}

export const TODAY_KEY = ["scan", "today"] as const;

// What this person recorded today. The server is the record, so the list survives a reload.
export const todayOptions = (enabled: boolean) =>
  queryOptions({
    queryKey: TODAY_KEY,
    queryFn: () => getJson<List<MyMovement>>("/api/movements?by=me&since=today&limit=50"),
    enabled,
  });

export const UNDO_WINDOW_MS = 10_000;
export const SAME_CODE_MS = 5_000;
export const OTHER = "__other";

// Only the store scans stock out and in. Each scan is a request that a manager or the owner approves on the
// Requests screen; then the stock moves. Everyone else can look a part up but not change stock.
export function modesFor(role: Role): Mode[] {
  return role === "store" ? ["issue", "receive"] : [];
}

// Who sees the Stock out / Stock in choice. A manager or the owner sees it too, to follow what the store is doing,
// but only the store confirms a scan (see modesFor).
export const viewModesFor = (role: Role): Mode[] => (role === "store" || role === "admin" || role === "manager" ? ["issue", "receive"] : []);

export const lookupPart = (code: string): Promise<ScanPart> =>
  getJson<ScanPart>(`/api/parts/by-code/${encodeURIComponent(code)}`);

export const mechanicsOptions = () =>
  queryOptions({
    queryKey: ["scan", "mechanics"],
    queryFn: () => getJson<List<Mechanic>>("/api/users?role=mechanic"),
    staleTime: 5 * 60_000,
  });

// The Idempotency-Key makes a retry safe: the server does the work once and repeats its answer.
const keyed = (key: string): Record<string, string> => ({ "Idempotency-Key": key });

export const createIssue = (body: { sku: string; qty: number; requestedByName: string }, key: string): Promise<IssueResult> =>
  sendJson<IssueResult>("/api/issue-requests", "POST", body, keyed(key));

export const cancelIssue = (id: string): Promise<unknown> =>
  sendJson(`/api/issue-requests/${encodeURIComponent(id)}/undo`, "POST", {});

// A delivery is scanned as a receipt. It waits for one approval, then adds the stock. `ref` is the purchase
// order it is for, so the order counts it once approved.
export const createReceipt = (body: { sku: string; qty: number; ref?: string }, key: string): Promise<IssueResult> =>
  sendJson<IssueResult>("/api/issue-requests", "POST", { ...body, kind: "receive" }, keyed(key));

export const receiveStock = (sku: string, qty: number, key: string, ref?: string): Promise<ReceiveResult> =>
  sendJson<ReceiveResult>(`/api/parts/${encodeURIComponent(sku)}/moves`, "POST", { type: "receive", qty, ...(ref ? { ref } : {}) }, keyed(key));

export const undoReceive = (sku: string, moveId: string): Promise<unknown> =>
  sendJson(`/api/parts/${encodeURIComponent(sku)}/moves/${encodeURIComponent(moveId)}/undo`, "POST", {});

// Per-person conveniences: the last mode and the last "Issue to" choice. Storage can be unavailable.
export function remember(key: "scan.mode" | "scan.mechanic", value?: string): string | null {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: the page works without it.
  }
  return value ?? null;
}
