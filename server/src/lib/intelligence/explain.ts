import type { Pattern } from "../forecast/forecast.js";

const perDay = (n: number): string => (n >= 10 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, ""));
const days = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;

interface CoverReason {
  avgDaily: number;
  leadDays: number;
  pattern: Pattern;
}

// Never a prediction without its reason, in words a storekeeper can check against what they know.
export function explainCover({ avgDaily, leadDays, pattern }: CoverReason): string {
  if (avgDaily <= 0) return "Not issued in the last 90 days, so there is nothing to base a forecast on.";
  const how =
    pattern === "occasional"
      ? `Issued in lumps, about ${perDay(avgDaily)} a day on average`
      : `Using about ${perDay(avgDaily)} a day over the last 90 days`;
  return `${how}; the supplier usually delivers in ${days(leadDays)}.`;
}

export function explainReorderPoint({ avgDaily, leadDays, safety }: { avgDaily: number; leadDays: number; safety: number }): string {
  return `${perDay(avgDaily)} a day for ${days(leadDays)} of delivery, plus ${safety} spare for busy days.`;
}
