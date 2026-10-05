import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { COUNTS_KEY, QUEUE_EVENT, isOfflineError, loadWaiting, saveLine, storeWaiting, type CountLine, type Waiting } from "../lib/stockCounts";

export interface SaveOutcome {
  status: "saved" | "waiting";
  line?: CountLine;
}

/**
 * Saves one counted part. With no connection the count is kept in this browser and sent when it is back,
 * so a storekeeper in a dead corner of the warehouse can keep going.
 */
export function useCountSave(countId: string): {
  save: (sku: string, counted: number) => Promise<SaveOutcome>;
  waiting: Waiting[];
  error: string | null;
} {
  const client = useQueryClient();
  const [waiting, setWaiting] = useState<Waiting[]>(() => loadWaiting().filter((w) => w.countId === countId));
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback((): Promise<void> => client.invalidateQueries({ queryKey: COUNTS_KEY }), [client]);

  // Sending what waited is left to useCountQueue; this only follows the queue as it changes.
  useEffect(() => {
    const reload = (): void => setWaiting(loadWaiting().filter((w) => w.countId === countId));
    window.addEventListener(QUEUE_EVENT, reload);
    return () => window.removeEventListener(QUEUE_EVENT, reload);
  }, [countId]);

  const save = useCallback(
    async (sku: string, counted: number): Promise<SaveOutcome> => {
      setError(null);
      const queue = (): SaveOutcome => {
        const all = [...loadWaiting().filter((w) => !(w.countId === countId && w.sku === sku)), { countId, sku, counted }];
        storeWaiting(all);
        return { status: "waiting" };
      };
      if (!navigator.onLine) return queue();
      try {
        const line = await saveLine(countId, sku, counted);
        await refresh();
        return { status: "saved", line };
      } catch (e) {
        if (isOfflineError(e)) return queue();
        setError(e instanceof Error ? e.message : "Couldn't save the count. Try again.");
        throw e;
      }
    },
    [countId, refresh],
  );

  return { save, waiting, error };
}
