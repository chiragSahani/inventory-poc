import { LOW_STOCK_KEY } from "../lib/lowStock";
import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { REQUESTS_KEY } from "../lib/requests";
import {
  DASHBOARD_KEY,
  approveRequest,
  declineRequest,
  undoRequest,
  type Decision,
} from "../lib/dashboard";

export type LocalStatus = "approved" | "declined" | "waiting";
export interface UndoToast {
  requestId: string;
  message: string;
}

const without = (map: Record<string, LocalStatus>, id: string): Record<string, LocalStatus> =>
  Object.fromEntries(Object.entries(map).filter(([key]) => key !== id));

function resolve(result: Decision): { status: LocalStatus; message: string } | null {
  if (result.outcome === "approved") return { status: "approved", message: "Approved. Stock updated." };
  if (result.outcome === "rejected") return { status: "declined", message: "Declined." };
  if (result.outcome === "waiting") {
    return { status: "waiting", message: "Approved. Waiting for the other approver." };
  }
  return null;
}

// Approve and decline mark the row at once, then settle with the server's answer. Counts and lists
// refresh when the Undo toast closes, so the row does not vanish while its Undo is still on offer.
export function useDecisions(): {
  local: Record<string, LocalStatus>;
  resolved: number;
  toast: UndoToast | null;
  error: string | null;
  approve: (id: string) => void;
  decline: (id: string, reason?: string) => void;
  undo: (id: string) => void;
  closeToast: () => void;
} {
  const client = useQueryClient();
  const [local, setLocal] = useState<Record<string, LocalStatus>>({});
  const [toast, setToast] = useState<UndoToast | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback((): void => {
    void client.invalidateQueries({ queryKey: DASHBOARD_KEY });
    void client.invalidateQueries({ queryKey: REQUESTS_KEY });
    // An approval or an undo moves stock, so the lists that show it are stale too.
    void client.invalidateQueries({ queryKey: ["parts"] });
    void client.invalidateQueries({ queryKey: LOW_STOCK_KEY });
  }, [client]);

  const closeToast = useCallback((): void => {
    setToast(null);
    refresh();
  }, [refresh]);

  const revert = useCallback((id: string, message: string): void => {
    setLocal((l) => without(l, id));
    setError(message);
  }, []);

  const decide = useCallback(
    async (id: string, optimistic: LocalStatus, send: () => Promise<Decision>): Promise<void> => {
      setError(null);
      setLocal((l) => ({ ...l, [id]: optimistic }));
      try {
        const result = await send();
        const settled = resolve(result);
        if (!settled) {
          revert(id, result.message);
          refresh();
          return;
        }
        setLocal((l) => ({ ...l, [id]: settled.status }));
        setToast({ requestId: id, message: settled.message });
      } catch (e) {
        revert(id, e instanceof Error ? e.message : "Something went wrong. Please try again.");
      }
    },
    [refresh, revert],
  );

  const undo = useCallback(
    (id: string): void => {
      setToast(null);
      undoRequest(id)
        .then(() => {
          setLocal((l) => without(l, id));
          refresh();
        })
        .catch((e: unknown) => {
          setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
          refresh();
        });
    },
    [refresh],
  );

  return {
    local,
    resolved: Object.values(local).filter((s) => s !== "waiting").length,
    toast,
    error,
    approve: (id) => void decide(id, "approved", () => approveRequest(id)),
    decline: (id, reason) => void decide(id, "declined", () => declineRequest(id, reason)),
    undo,
    closeToast,
  };
}
