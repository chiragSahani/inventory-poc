import { HttpError } from "./http";
import { cancelIssue, createIssue, receiveStock, undoReceive, type Mode } from "./scan";

// One movement, with the Idempotency-Key that keeps a retry from saving it twice.
export interface Pending {
  key: string;
  mode: Mode;
  sku: string;
  partName: string;
  qty: number;
  requestedByName: string;
  at: number;
  /** The purchase order a receive belongs to. */
  ref?: string;
}

export interface SavedMove {
  id: string;
  /** An issue that is waiting for approval: no stock has moved yet. */
  awaitingApproval: boolean;
  message: string;
  undo: () => Promise<unknown>;
}

// Issue creates a request (approved at once for routine parts, otherwise it waits for approval).
// Receive adds stock straight away.
export async function saveMove(p: Pending): Promise<SavedMove> {
  if (p.mode === "receive") {
    const done = await receiveStock(p.sku, p.qty, p.key, p.ref);
    return {
      id: done.id,
      awaitingApproval: false,
      message: `${p.qty} × ${p.partName} received`,
      undo: () => undoReceive(p.sku, done.id),
    };
  }
  const made = await createIssue({ sku: p.sku, qty: p.qty, requestedByName: p.requestedByName }, p.key);
  const awaitingApproval = made.status === "pending";
  return {
    id: made.id,
    awaitingApproval,
    message: awaitingApproval
      ? `${made.id} sent for approval: ${p.qty} × ${p.partName} for ${p.requestedByName}`
      : `${p.qty} × ${p.partName} issued to ${p.requestedByName}`,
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
