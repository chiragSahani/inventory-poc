import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateStock } from "../lib/invalidate";
import { COUNTS_KEY, QUEUE_EVENT, flushCountQueue, loadActions, storeActions, type Action, type Flushed, type NewAction } from "../lib/stockCounts";

/**
 * Starting, finishing and approving a count with no connection. The action waits in this browser and is
 * sent, after any counted lines, when the connection is back. `onFlushed` reports what happened.
 */
export function useCountQueue(onFlushed?: (result: Flushed) => void): { actions: Action[]; enqueue: (a: NewAction) => void } {
  const client = useQueryClient();
  const [actions, setActions] = useState<Action[]>(loadActions);

  const flush = useCallback(async (): Promise<void> => {
    const result = await flushCountQueue();
    if (result.sent > 0 || result.failed.length > 0) {
      await Promise.all([client.invalidateQueries({ queryKey: COUNTS_KEY }), invalidateStock(client)]);
      onFlushed?.(result);
    }
  }, [client, onFlushed]);

  useEffect(() => {
    const reload = (): void => setActions(loadActions());
    const online = (): void => void flush();
    window.addEventListener(QUEUE_EVENT, reload);
    window.addEventListener("online", online);
    online();
    return () => {
      window.removeEventListener(QUEUE_EVENT, reload);
      window.removeEventListener("online", online);
    };
  }, [flush]);

  const enqueue = useCallback((a: NewAction): void => {
    storeActions([...loadActions(), { ...a, key: crypto.randomUUID() } as Action]);
  }, []);

  return { actions, enqueue };
}
