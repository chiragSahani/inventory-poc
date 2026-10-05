const numbers = new Intl.NumberFormat("en-IN");

export const formatNumber = (n: number): string => numbers.format(n);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// "just now", "25 min ago" and "2 h ago" under a day, then "4 Oct", and "4 Oct 2025" from another year.
export function formatRelative(when: string | Date, now: Date = new Date()): string {
  const date = new Date(when);
  const diff = Math.max(0, now.getTime() - date.getTime());
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} h ago`;
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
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

const rupeesWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const LAKH = 1e5;
const CRORE = 1e7;
const trim = (n: number, digits: number): string => String(Number(n.toFixed(digits)));

// "₹64,300" below a lakh. With compact, "₹1.24L" and "₹3.4Cr" from a lakh up; show the exact value in a tooltip.
export function formatINR(n: number, { compact = false }: { compact?: boolean } = {}): string {
  const abs = Math.abs(n);
  if (!compact || abs < LAKH) return rupeesWhole.format(n);
  const sign = n < 0 ? "-" : "";
  return abs >= CRORE ? `${sign}₹${trim(abs / CRORE, 2)}Cr` : `${sign}₹${trim(abs / LAKH, 2)}L`;
}

// Chart axes: ₹0, ₹1.5K, ₹3K, then ₹1L, ₹1.5L, ₹2Cr.
export function formatINRAxis(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= CRORE) return `${sign}₹${trim(abs / CRORE, 1)}Cr`;
  if (abs >= LAKH) return `${sign}₹${trim(abs / LAKH, 1)}L`;
  if (abs >= 1000) return `${sign}₹${trim(abs / 1000, 1)}K`;
  return `${sign}₹${trim(abs, 0)}`;
}

// "58.7%": one decimal under 100, none from 100 up.
export const formatPercent = (n: number): string => `${Math.abs(n) >= 100 ? Math.round(n) : trim(n, 1)}%`;

export type DeltaTone = "success" | "warning" | "danger" | "neutral";
export interface Delta {
  text: string;
  tone: DeltaTone;
  icon: "up" | "down" | null;
}

/** Which way is good news: "up" (stock value), "down" (consumption, out of stock) or "none". */
export type GoodDirection = "up" | "down" | "none";

// The colour follows the meaning, not the arrow: moving the good way is success, the bad way is `badTone`
// (a warning by default), and a metric with no good way, or falling stock value, stays neutral.
function deltaTone(direction: "up" | "down", good: GoodDirection, badTone: "warning" | "danger"): DeltaTone {
  if (good === "none") return "neutral";
  if (direction === good) return "success";
  return good === "up" ? "neutral" : badTone;
}

export function formatDeltaPct(pct: number | null, good: GoodDirection, badTone: "warning" | "danger" = "warning"): Delta {
  if (pct === null) return { text: "New", tone: "neutral", icon: null };
  if (pct === 0) return { text: "0%", tone: "neutral", icon: null };
  const direction = pct > 0 ? "up" : "down";
  const tone = deltaTone(direction, good, badTone);
  return { text: formatPercent(Math.abs(pct)), tone, icon: direction };
}

export function formatDelta(curr: number, prev: number, good: GoodDirection, badTone: "warning" | "danger" = "warning"): Delta {
  return formatDeltaPct(prev === 0 ? null : ((curr - prev) / prev) * 100, good, badTone);
}
