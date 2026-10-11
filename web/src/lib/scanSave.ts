import { HttpError } from "./http";
import { cancelIssue, createIssue, createReceipt, type Mode } from "./scan";

// One movement, with the Idempotency-Key that keeps a retry from saving it twice.
export interface Pending {
  key: string;
  mode: Mode;
  sku: string;
  partName: string;
  qty: number;
  /** Stock out: who it goes to. */
  customerId?: string;
  customerName?: string;
  /** Stock in without an order: the vendor it came from. */
  supplierId?: string;
  at: number;
  /** The purchase order a receive belongs to. */
  ref?: string;
}

export interface SavedMove {
  id: string;
  /** Waiting for approval: no stock has moved yet. */
  awaitingApproval: boolean;
  message: string;
  undo: () => Promise<unknown>;
}

// Both directions are requests that wait for one approval from a manager or the owner. Only a routine, low-value
// issue is approved at once; a receipt always waits. No stock moves until a request is approved.
export async function saveMove(p: Pending): Promise<SavedMove> {
  if (p.mode === "receive") {
    const made = await createReceipt({ sku: p.sku, qty: p.qty, ...(p.ref ? { ref: p.ref } : { supplierId: p.supplierId }) }, p.key);
    return {
      id: made.id,
      awaitingApproval: true,
      message: `${made.id} sent for approval: ${p.qty} × ${p.partName} to stock in`,
      undo: () => cancelIssue(made.id),
    };
  }
  const made = await createIssue({ sku: p.sku, qty: p.qty, customerId: p.customerId ?? "" }, p.key);
  const awaitingApproval = made.status === "pending";
  return {
    id: made.id,
    awaitingApproval,
    message: awaitingApproval
      ? `${made.id} sent for approval: ${p.qty} × ${p.partName} for ${p.customerName ?? "the customer"}`
      : `${p.qty} × ${p.partName} issued to ${p.customerName ?? "the customer"}`,
    undo: () => cancelIssue(made.id),
  };
}

export const SAVE_FAILED = "Couldn't save. Check your connection and try again.";

export interface SaveError {
  message: string;
  /** The same request can safely be sent again. */
  retry: boolean;
}

export function saveError(e: unknown): SaveError {
  if (e instanceof HttpError && (e.status === 0 || e.status >= 500)) return { message: SAVE_FAILED, retry: true };
  return { message: e instanceof Error ? e.message : SAVE_FAILED, retry: false };
}

const QUEUE_KEY = "scan.queue";

export function loadQueue(): Pending[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as Pending[]) : [];
  } catch {
    return [];
  }
}

export function storeQueue(items: Pending[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Storage blocked: the queue still works until the page is closed.
  }
}
