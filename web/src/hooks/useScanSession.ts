import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { stockLevel } from "../components/ui/StockBadge";
import type { SessionRow } from "../components/scan/SessionPanel";
import { invalidateStock } from "../lib/invalidate";
import { confirmFeedback } from "../lib/feedback";
import { createCustomer, CUSTOMERS_KEY, type Customer } from "../lib/customers";
import { TODAY_KEY, cancelIssue, todayOptions, undoReceive, type Mode, type MyMovement, type ScanPart } from "../lib/scan";
import { loadQueue, saveError, saveMove, type Pending, type SaveError, type SavedMove } from "../lib/scanSave";
import { useOfflineQueue } from "./useOfflineQueue";

export interface ToastState {
  key: string;
  message: string;
  detail?: string;
  undo?: () => Promise<unknown>;
}

export type ConfirmResult = { status: "saved"; part: ScanPart | null } | { status: "queued" } | { status: "error" };

interface ConfirmArgs {
  part: ScanPart;
  mode: Mode;
  qty: number;
  /** Stock out: an existing customer, or a new one to add first. */
  customer?: { id: string; name: string } | { id?: undefined; name: string; phone: string };
  /** Stock in without an order. */
  supplierId?: string;
  ref?: string;
  /** Called once a new customer is saved, so a retry uses it instead of adding it twice. */
  onCustomerAdded?: (customer: Customer) => void;
}

const localRow = (p: Pending, state: "queued" | "failed"): SessionRow => ({
  key: p.key,
  kind: p.mode === "issue" ? "issued" : "received",
  pending: false,
  sync: state,
  sku: p.sku,
  part: p.partName,
  who: p.mode === "issue" ? (p.customerName ?? "") : "you",
  qty: p.qty,
  at: p.at,
});

function lowStockLine(part: ScanPart, updated: ScanPart): string | undefined {
  const level = stockLevel(updated.onHand, updated.reorderAt ?? 0);
  if (updated.reorderAt === null || level === "ok") return undefined;
  const state = level === "out" ? "out of stock" : `low (${updated.onHand} left)`;
  return `${part.name} is now ${state}.`;
}

const fromServer = (m: MyMovement): SessionRow => ({
  key: m.id,
  kind: m.kind,
  pending: m.pending,
  sku: m.sku,
  part: m.partName,
  who: m.who || "someone",
  qty: m.qty,
  at: Date.parse(m.at),
});

// Everything that happens after "confirm": saving with an Idempotency-Key, queueing while offline,
// the Undo toast, and today's list. Saved work comes from the server, so it survives a reload; only
// movements waiting to sync (or refused when they tried) live on this device.
export function useScanSession(
  refreshPart: (sku: string) => Promise<ScanPart>,
  listEnabled: boolean,
): {
  rows: SessionRow[];
  toast: ToastState | null;
  saving: boolean;
  error: SaveError | null;
  announcement: string;
  confirm: (args: ConfirmArgs) => Promise<ConfirmResult>;
  undoRow: (row: SessionRow) => Promise<void>;
  undoToast: () => Promise<void>;
  closeToast: () => void;
  announce: (text: string) => void;
  clearError: () => void;
} {
  const client = useQueryClient();
  const refresh = useRef(refreshPart);
  useEffect(() => {
    refresh.current = refreshPart;
  });
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const today = useQuery(todayOptions(listEnabled)).data;
  const [local, setLocal] = useState<SessionRow[]>(() => loadQueue().map((p) => localRow(p, "queued")));
  const [toast, setToast] = useState<ToastState | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<SaveError | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const rows = useMemo(
    () => [...local, ...(today?.items ?? []).map(fromServer)].sort((a, b) => b.at - a.at),
    [local, today],
  );

  const refreshLists = useCallback(async (): Promise<void> => {
    void invalidateStock(client);
    await client.invalidateQueries({ queryKey: TODAY_KEY });
  }, [client]);

  const queue = useOfflineQueue({
    onSynced: (p, saved) => {
      setLocal((r) => r.filter((x) => x.key !== p.key));
      setAnnouncement(`Back online. ${saved.message}`);
      void refreshLists();
    },
    onFailed: (p, message) => {
      setLocal((r) => r.map((x) => (x.key === p.key ? localRow(p, "failed") : x)));
      setAnnouncement(`Couldn't save ${p.qty} × ${p.partName}. ${message}`);
    },
  });
  const { enqueue } = queue;

  const queueOffline = useCallback(
    (p: Pending): ConfirmResult => {
      enqueue(p);
      attempt.current = null;
      setLocal((r) => [localRow(p, "queued"), ...r]);
      setAnnouncement("Saved on this device. It will sync when you're back online.");
      return { status: "queued" };
    },
    [enqueue],
  );

  const settle = useCallback(
    async (p: Pending, part: ScanPart, move: SavedMove): Promise<ConfirmResult> => {
      attempt.current = null;
      confirmFeedback();
      const [updated] = await Promise.all([refresh.current(p.sku).catch(() => null), refreshLists()]);
      const detail = updated && p.mode === "issue" && !move.awaitingApproval ? lowStockLine(part, updated) : undefined;
      setToast({ key: move.id, message: move.message, detail, undo: move.undo });
      setAnnouncement(detail ? `${move.message}. ${detail}` : move.message);
      return { status: "saved", part: updated };
    },
    [refreshLists],
  );

  // A new customer is saved first. If the request that follows fails, the customer is already there and the
  // card switches to it, so trying again does not add the name twice.
  const addCustomer = useCallback(
    async ({ customer, onCustomerAdded }: ConfirmArgs): Promise<{ id?: string; name: string } | null> => {
      if (!customer || customer.id !== undefined) return customer ?? null;
      const made = await createCustomer({ name: customer.name, ...(customer.phone.trim() ? { phone: customer.phone.trim() } : {}) });
      onCustomerAdded?.(made);
      void client.invalidateQueries({ queryKey: CUSTOMERS_KEY });
      return made;
    },
    [client],
  );

  const confirm = useCallback(
    async (args: ConfirmArgs): Promise<ConfirmResult> => {
      const { part, mode, qty, supplierId, ref } = args;
      setSaving(true);
      setError(null);
      let pending: Pending | null = null;
      try {
        const customer = await addCustomer(args);
        const signature = `${mode}|${part.sku}|${qty}|${customer?.id ?? ""}|${supplierId ?? ""}|${ref ?? ""}`;
        // The same entry sent again (a retry) keeps its key; any change makes a new request.
        if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
        pending = {
          key: attempt.current.key,
          mode,
          sku: part.sku,
          partName: part.name,
          qty,
          at: Date.now(),
          ...(customer ? { customerId: customer.id, customerName: customer.name } : {}),
          ...(supplierId ? { supplierId } : {}),
          ...(ref ? { ref } : {}),
        };
        if (!navigator.onLine) return queueOffline(pending);
        return await settle(pending, part, await saveMove(pending));
      } catch (e) {
        const failure = saveError(e);
        if (pending && failure.retry && !navigator.onLine) return queueOffline(pending);
        setError(failure);
        return { status: "error" };
      } finally {
        setSaving(false);
      }
    },
    [addCustomer, queueOffline, settle],
  );

  const undoMove = useCallback(
    async (run: () => Promise<unknown>): Promise<void> => {
      try {
        await run();
        setAnnouncement("Undone.");
        await refreshLists();
      } catch (e) {
        setError(saveError(e));
      }
    },
    [refreshLists],
  );

  const undoRow = useCallback(
    async (row: SessionRow): Promise<void> => {
      if (row.sync) {
        queue.remove(row.key);
        setLocal((r) => r.filter((x) => x.key !== row.key));
        return;
      }
      await undoMove(() => (row.kind === "received" ? undoReceive(row.sku, row.key) : cancelIssue(row.key)));
    },
    [queue, undoMove],
  );

  const undoToast = useCallback(async (): Promise<void> => {
    if (!toast?.undo) return;
    const { undo } = toast;
    setToast(null);
    await undoMove(undo);
  }, [toast, undoMove]);

  return {
    rows,
    toast,
    saving,
    error,
    announcement,
    confirm,
    undoRow,
    undoToast,
    closeToast: () => setToast(null),
    announce: setAnnouncement,
    clearError: () => setError(null),
  };
}
