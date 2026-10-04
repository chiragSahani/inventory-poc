const numbers = new Intl.NumberFormat("en-IN");

export const formatNumber = (n: number): string => numbers.format(n);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// "25 min ago" under 24 hours, then "4 Oct".
export function timeAgo(when: string | Date, now: Date = new Date()): string {
  const date = new Date(when);
  const diff = Math.max(0, now.getTime() - date.getTime());
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} hr ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

const plural = (n: number, unit: string, units = `${unit}s`): string => `${n} ${n === 1 ? unit : units}`;

// "25 min", "3 hours", "2 days": how old something is, without "ago".
export function ageOf(when: string | Date, now: Date = new Date()): string {
  const diff = Math.max(0, now.getTime() - new Date(when).getTime());
  if (diff < HOUR) return plural(Math.max(1, Math.floor(diff / MINUTE)), "min", "min");
  if (diff < DAY) return plural(Math.floor(diff / HOUR), "hour");
  return plural(Math.floor(diff / DAY), "day");
}

export const countOf = plural;
