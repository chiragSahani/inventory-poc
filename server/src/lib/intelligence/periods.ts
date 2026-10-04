import { DAY_MS } from "./types.js";

export type PeriodKey = "week" | "month" | "quarter";

export interface Windows {
  from: Date;
  to: Date;
  /** The same stretch of the period before: if we are 9 days into this month, 9 days into last month. */
  prevFrom: Date;
  prevTo: Date;
  label: string;
  prevLabel: string;
}

const LABELS: Record<PeriodKey, [string, string]> = {
  week: ["This week", "last week"],
  month: ["This month", "last month"],
  quarter: ["This quarter", "last quarter"],
};

function startOf(key: PeriodKey, now: Date): Date {
  if (key === "week") return new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  if (key === "month") return new Date(now.getFullYear(), now.getMonth(), 1);
  return new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
}

function previousStart(key: PeriodKey, from: Date): Date {
  if (key === "week") return new Date(from.getFullYear(), from.getMonth(), from.getDate() - 7);
  return new Date(from.getFullYear(), from.getMonth() - (key === "month" ? 1 : 3), 1);
}

// Dates are local to the server, which runs on shop time.
export function periodWindows(key: PeriodKey, now: Date = new Date()): Windows {
  const from = startOf(key, now);
  const prevFrom = previousStart(key, from);
  const prevTo = new Date(Math.min(prevFrom.getTime() + (now.getTime() - from.getTime()), from.getTime()));
  const [label, prevLabel] = LABELS[key];
  return { from, to: now, prevFrom, prevTo, label, prevLabel };
}

export interface Bucket {
  label: string;
  from: Date;
  to: Date;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const shortDate = (d: Date): string => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });

// Bars for the consumption card: a week shows days, a month or quarter shows weeks.
export function buckets(key: PeriodKey, from: Date, to: Date): Bucket[] {
  const step = key === "week" ? DAY_MS : 7 * DAY_MS;
  const out: Bucket[] = [];
  for (let at = from.getTime(); at < to.getTime(); at += step) {
    const start = new Date(at);
    out.push({
      label: key === "week" ? (DAY_NAMES[start.getDay()] ?? "") : shortDate(start),
      from: start,
      to: new Date(Math.min(at + step, to.getTime())),
    });
  }
  return out;
}

// Percent change, or null when there is nothing before to compare with.
export function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
