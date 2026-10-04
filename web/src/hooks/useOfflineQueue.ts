import { useCallback, useEffect, useRef } from "react";
import { HttpError } from "../lib/http";
import { loadQueue, saveMove, storeQueue, type Pending, type SavedMove } from "../lib/scanSave";

interface Handlers {
  onSynced: (p: Pending, saved: SavedMove) => void;
  onFailed: (p: Pending, message: string) => void;
}

// Movements saved while offline. They are kept on this device and sent, one at a time and with their
// original Idempotency-Key, when the connection returns. A refusal from the server drops the item and
// reports it; a lost connection leaves it queued.
export function useOfflineQueue(handlers: Handlers): {
  enqueue: (p: Pending) => void;
  remove: (key: string) => void;
} {
  const queue = useRef<Pending[]>([]);
  const busy = useRef(false);
  const latest = useRef(handlers);

  useEffect(() => {
    latest.current = handlers;
  });
  const remove = useCallback((key: string): void => {
    queue.current = queue.current.filter((p) => p.key !== key);
    storeQueue(queue.current);
  }, []);

  const flush = useCallback(async (): Promise<void> => {
    if (busy.current || !navigator.onLine) return;
    busy.current = true;
    try {
      for (const p of [...queue.current]) {
        try {
          latest.current.onSynced(p, await saveMove(p));
        } catch (e) {
          if (e instanceof HttpError && e.status === 0) return;
          latest.current.onFailed(p, e instanceof Error ? e.message : "It could not be saved.");
        }
        remove(p.key);
      }
    } finally {
      busy.current = false;
    }
  }, [remove]);

  useEffect(() => {
    queue.current = loadQueue();
    window.addEventListener("online", flush);
    void flush();
    return () => window.removeEventListener("online", flush);
  }, [flush]);

  const enqueue = useCallback((p: Pending): void => {
    queue.current = [...queue.current, p];
    storeQueue(queue.current);
  }, []);

  return { enqueue, remove };
}
