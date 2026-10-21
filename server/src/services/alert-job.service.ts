import { logger } from "../lib/logger.js";
import { claimDailyRun } from "../repositories/insight.repository.js";
import { alertOverdueOrders } from "./push.service.js";

// India has no daylight saving, so "9 am in India" is always 03:30 UTC.
const IST_OFFSET_MS = 330 * 60 * 1000;

export function msUntilIstHour(hour: number, now: Date): number {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const next = new Date(ist);
  next.setUTCHours(hour, 0, 0, 0);
  if (next <= ist) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - ist.getTime();
}

export interface AlertJob {
  stop: () => void;
}

// Once a morning (India time), one server tells the owner and managers which orders became overdue.
export function startAlertJob(hour = 9): AlertJob {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const schedule = (): void => {
    if (stopped) return;
    timer = setTimeout(() => {
      void (async () => {
        try {
          if (await claimDailyRun(new Date().toISOString().slice(0, 10), "po_overdue_alert")) await alertOverdueOrders();
        } catch (err) {
          logger.error({ err }, "alerts.overdue_failed");
        }
        schedule();
      })();
    }, msUntilIstHour(hour, new Date()));
    timer.unref();
  };
  schedule();
  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
