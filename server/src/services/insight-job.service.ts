import { onMovementRecorded } from "../lib/movement-events.js";
import { logger } from "../lib/logger.js";
import { claimDailyRun } from "../repositories/insight.repository.js";
import { recomputeAll, recomputeParts } from "./insight.service.js";
import { alertStock } from "./push.service.js";
import { repairOnHand } from "./stock.service.js";

const REFRESH_AFTER_MS = 1500;

function msUntil(hour: number, now: Date): number {
  const next = new Date(now);
  next.setHours(hour, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

export interface InsightJob {
  stop: () => void;
}

// Starts the insight refresh: the whole store once a night at `hour`, and a single part a moment after each
// stock movement (waiting so a burst of scans is one refresh, and a transaction has finished).
export function startInsightJob(hour = 2): InsightJob {
  const pending = new Set<string>();
  let flush: NodeJS.Timeout | undefined;
  let nightly: NodeJS.Timeout | undefined;
  let stopped = false;

  const unlisten = onMovementRecorded((sku) => {
    pending.add(sku);
    clearTimeout(flush);
    flush = setTimeout(() => {
      const skus = [...pending];
      pending.clear();
      recomputeParts(skus)
        .then((alerts) => alertStock(alerts))
        .catch((err: unknown) => logger.error({ err }, "insights.refresh_failed"));
    }, REFRESH_AFTER_MS);
    flush.unref();
  });

  const schedule = (): void => {
    if (stopped) return;
    nightly = setTimeout(() => {
      void (async () => {
        try {
          if (await claimDailyRun(dayKey(new Date()))) {
            await repairOnHand();
            await recomputeAll();
          }
        } catch (err) {
          logger.error({ err }, "insights.nightly_failed");
        }
        schedule();
      })();
    }, msUntil(hour, new Date()));
    nightly.unref();
  };
  schedule();

  return {
    stop: () => {
      stopped = true;
      unlisten();
      clearTimeout(flush);
      clearTimeout(nightly);
    },
  };
}
