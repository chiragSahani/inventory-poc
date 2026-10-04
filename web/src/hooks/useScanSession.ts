import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { stockLevel } from "../components/ui/StockBadge";
import type { SessionRow } from "../components/scan/SessionPanel";
import { DASHBOARD_KEY } from "../lib/dashboard";
import { confirmFeedback } from "../lib/feedback";
import type { Mode, ScanPart } from "../lib/scan";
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
  name: string;
}

const rowOf = (p: Pending, state: SessionRow["sync"], awaiting = false, id = p.key): SessionRow => ({
  key: id,
  kind: p.mode === "issue" ? "issued" : "received",
  pending: awaiting,
  sync: state,
  part: p.partName,
  who: p.mode === "issue" ? p.issuedTo : "you",
  qty: p.qty,
  at: p.at,
});

function lowStockLine(part: ScanPart, updated: ScanPart): string | undefined {
  const level = stockLevel(updated.onHand, updated.reorderAt ?? 0);
  if (updated.reorderAt === null || level === "ok") return undefined;
  const state = level === "out" ? "out of stock" : `low (${updated.onHand} left)`;
  return `${part.name} is now ${state}. Added to the order list.`;
}

// Everything that happens after "confirm": saving with an Idempotency-Key, queueing while offline,
// the Undo toast, and the list of what was scanned this session.
export function useScanSession(refreshPart: (sku: string) => Promise<ScanPart>): {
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
  const undoers = useRef(new Map<string, () => Promise<unknown>>());
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const [rows, setRows] = useState<SessionRow[]>(() => loadQueue().map((p) => rowOf(p, "queued")));
  const [toast, setToast] = useState<ToastState | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<SaveError | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const refreshDashboard = useCallback((): void => {
    void client.invalidateQueries({ queryKey: DASHBOARD_KEY });
  }, [client]);

  const queue = useOfflineQueue({
    onSynced: (p, saved) => {
      undoers.current.set(saved.id, saved.undo);
      setRows((r) => r.map((x) => (x.key === p.key ? rowOf(p, undefined, saved.awaitingApproval, saved.id) : x)));
      setAnnouncement(`Back online. ${saved.message}`);
      refreshDashboard();
    },
    onFailed: (p, message) => {
      setRows((r) => r.map((x) => (x.key === p.key ? rowOf(p, "failed") : x)));
      setAnnouncement(`Couldn't save ${p.qty} × ${p.partName}. ${message}`);
    },
  });

  const { enqueue } = queue;

  const queueOffline = useCallback(
    (p: Pending): ConfirmResult => {
      enqueue(p);
      attempt.current = null;
      setRows((r) => [rowOf(p, "queued"), ...r]);
      setAnnouncement("Saved on this device. It will sync when you're back online.");
      return { status: "queued" };
    },
    [enqueue],
  );

  const settle = useCallback(
    async (p: Pending, part: ScanPart, move: SavedMove): Promise<ConfirmResult> => {
      attempt.current = null;
      confirmFeedback();
      undoers.current.set(move.id, move.undo);
      setRows((r) => [rowOf(p, undefined, move.awaitingApproval, move.id), ...r]);
      const updated = await refresh.current(p.sku).catch(() => null);
      const detail = updated && p.mode === "issue" && !move.awaitingApproval ? lowStockLine(part, updated) : undefined;
      setToast({ key: move.id, message: move.message, detail, undo: move.undo });
      setAnnouncement(detail ? `${move.message}. ${detail}` : move.message);
      refreshDashboard();
      return { status: "saved", part: updated };
    },
    [refreshDashboard],
  );

  const confirm = useCallback(
    async ({ part, mode, qty, name }: ConfirmArgs): Promise<ConfirmResult> => {
      const signature = `${mode}|${part.sku}|${qty}|${name}`;
      // The same entry sent again (a retry) keeps its key; any change makes a new request.
      if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
      const pending: Pending = { key: attempt.current.key, mode, sku: part.sku, partName: part.name, qty, issuedTo: name, at: Date.now() };
      setSaving(true);
      setError(null);
      try {
        if (!navigator.onLine) return queueOffline(pending);
        return await settle(pending, part, await saveMove(pending));
      } catch (e) {
        const failure = saveError(e);
        if (failure.retry && !navigator.onLine) return queueOffline(pending);
        setError(failure);
        return { status: "error" };
      } finally {
        setSaving(false);
      }
    },
    [queueOffline, settle],
  );

  const dropRow = (key: string): void => setRows((r) => r.filter((x) => x.key !== key));

  const undoMove = useCallback(
    async (key: string, run: () => Promise<unknown>): Promise<void> => {
      try {
        await run();
        dropRow(key);
        setAnnouncement("Undone.");
        refreshDashboard();
      } catch (e) {
        setError(saveError(e));
      }
    },
    [refreshDashboard],
  );

  const undoRow = useCallback(
    async (row: SessionRow): Promise<void> => {
      if (row.sync) {
        queue.remove(row.key);
        dropRow(row.key);
        return;
      }
      const run = undoers.current.get(row.key);
      if (run) await undoMove(row.key, run);
    },
    [queue, undoMove],
  );

  const undoToast = useCallback(async (): Promise<void> => {
    if (!toast?.undo) return;
    const { key, undo } = toast;
    setToast(null);
    await undoMove(key, undo);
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
