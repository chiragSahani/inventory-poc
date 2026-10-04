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

const clock = (d: Date): string => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
const sameDay = (a: Date, b: Date): boolean => a.toDateString() === b.toDateString();

// "25 min ago" and "2 h ago" under a day, then "Yesterday, 5:40 pm" or "4 Oct, 5:40 pm".
export function whenOf(when: string | Date, now: Date = new Date()): string {
  const date = new Date(when);
  const diff = Math.max(0, now.getTime() - date.getTime());
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} h ago`;
  const yesterday = new Date(now.getTime() - DAY);
  if (sameDay(date, yesterday)) return `Yesterday, ${clock(date)}`;
  return `${date.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${clock(date)}`;
}

export const isOlderThanADay = (when: string | Date, now: Date = new Date()): boolean =>
  now.getTime() - new Date(when).getTime() >= DAY;

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });

// "₹1,24,800" or "₹1,250.50".
export const formatRupees = (n: number): string => rupees.format(n);

// "4 Oct 2026".
export const formatDate = (when: string | Date): string =>
  new Date(when).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
