import { queryOptions } from "@tanstack/react-query";
import { getJson, sendJson } from "./http";
import type { Role } from "./auth";
import type { List } from "./dashboard";
import type { Customer } from "./customers";
import type { Vendor } from "./vendors";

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

// Who the stock goes to (out) or comes from (in), as the scan card needs it.
export interface Party {
  customers: Customer[];
  customerId: string;
  onCustomer: (id: string) => void;
  newName: string;
  onNewName: (name: string) => void;
  newPhone: string;
  onNewPhone: (phone: string) => void;
  /** Only the owner adds customers; everyone else picks one already set up. */
  canAddCustomer: boolean;
  vendors: Vendor[];
  vendorId: string;
  onVendor: (id: string) => void;
  /** Scanning for a purchase order: the vendor comes from the order, so it is shown, not chosen. */
  orderVendor: { name: string } | null;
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
export const NEW_CUSTOMER = "__new";

// Only the store scans stock out and in. Each scan is a request that a manager or the owner approves on the
// Requests screen; then the stock moves. Everyone else can look a part up but not change stock.
// The store, a manager and the owner all scan. The store's scans wait for a manager or the owner, a
// manager's for the owner, and the owner's move stock at once (see approvalNote).
export function modesFor(role: Role): Mode[] {
  return role === "store" || role === "manager" || role === "admin" ? ["issue", "receive"] : [];
}

export function approvalNote(role: Role, issuing: boolean): string {
  if (role === "admin") return issuing ? "Stock goes out as soon as you confirm." : "Stock is added as soon as you confirm.";
  if (role === "manager") return issuing ? "The owner approves this before the stock goes out." : "The owner approves this before the stock is added.";
  return issuing
    ? "A manager or the owner approves this before the stock goes out. Small routine items are approved at once."
    : "A manager or the owner approves this before the stock is added.";
}

export const viewModesFor = (role: Role): Mode[] => (role === "store" || role === "admin" || role === "manager" ? ["issue", "receive"] : []);

export const lookupPart = (code: string): Promise<ScanPart> =>
  getJson<ScanPart>(`/api/parts/by-code/${encodeURIComponent(code)}`);

// The Idempotency-Key makes a retry safe: the server does the work once and repeats its answer.
const keyed = (key: string): Record<string, string> => ({ "Idempotency-Key": key });

export const createIssue = (body: { sku: string; qty: number; customerId: string }, key: string): Promise<IssueResult> =>
  sendJson<IssueResult>("/api/issue-requests", "POST", body, keyed(key));

export const cancelIssue = (id: string): Promise<unknown> =>
  sendJson(`/api/issue-requests/${encodeURIComponent(id)}/undo`, "POST", {});

// A delivery is scanned as a receipt. It waits for one approval, then adds the stock. `ref` is the purchase
// order it is for, so the order counts it once approved and the vendor comes from the order. Without `ref`
// the receipt needs the vendor it came from.
export const createReceipt = (body: { sku: string; qty: number; ref?: string; supplierId?: string }, key: string): Promise<IssueResult> =>
  sendJson<IssueResult>("/api/issue-requests", "POST", { ...body, kind: "receive" }, keyed(key));

export const receiveStock = (sku: string, qty: number, key: string, ref?: string): Promise<ReceiveResult> =>
  sendJson<ReceiveResult>(`/api/parts/${encodeURIComponent(sku)}/moves`, "POST", { type: "receive", qty, ...(ref ? { ref } : {}) }, keyed(key));

export const undoReceive = (sku: string, moveId: string): Promise<unknown> =>
  sendJson(`/api/parts/${encodeURIComponent(sku)}/moves/${encodeURIComponent(moveId)}/undo`, "POST", {});

// Per-person conveniences: the last mode, customer and vendor. Storage can be unavailable.
export function remember(key: "scan.mode" | "scan.customer" | "scan.vendor", value?: string): string | null {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: the page works without it.
  }
  return value ?? null;
}
