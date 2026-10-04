import { forecast, type Confidence, type Pattern } from "../forecast/forecast.js";
import { DAY_MS, type Move } from "./types.js";

export interface Usage {
  /** Units per day the part is expected to be issued. */
  avgDaily: number;
  /** Day-to-day spread, used for safety stock. */
  stdDaily: number;
  pattern: Pattern;
  confidence: Confidence;
  issued90: number;
  /** Days in the window that count: days with nothing on the shelf are left out. */
  activeDays: number;
  lastIssueAt: Date | null;
}

const WINDOW = 90;
const RECENT = 30;
const RECENT_WEIGHT = 0.6;

const dayStart = (d: Date): number => Math.floor(d.getTime() / DAY_MS) * DAY_MS;
const isIssue = (m: Move): boolean => m.type === "issue" || m.type === "reversal";

// Net units issued per day and the days the shelf was empty. A day that starts with nothing on hand says
// nothing about demand, only about the stockout, so it is left out of the averages.
function dailyIssued(moves: Move[], now: Date): { issued: number[]; empty: boolean[] } {
  const ordered = [...moves].sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
  const today = dayStart(now);
  const issued = new Array<number>(WINDOW).fill(0);
  const empty = new Array<boolean>(WINDOW).fill(false);
  let balance = 0;
  let i = 0;
  for (let d = WINDOW - 1; d >= 0; d--) {
    const start = today - d * DAY_MS;
    while (i < ordered.length && ordered[i]!.created_at.getTime() < start) balance += ordered[i++]!.qty;
    empty[WINDOW - 1 - d] = balance <= 0;
    const end = start + DAY_MS;
    const slot = WINDOW - 1 - d;
    let day = 0;
    while (i < ordered.length && ordered[i]!.created_at.getTime() < end) {
      const m = ordered[i++]!;
      balance += m.qty;
      if (isIssue(m)) day -= m.qty;
    }
    issued[slot] = day;
  }
  return { issued, empty };
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : 0);

function spread(xs: number[]): number {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((v) => (v - m) ** 2)));
}

// avgDaily weighs the last 30 days at 60% and the 90-day average at 40%. That suits steady parts. For lumpy,
// rising or slowing parts a plain average misleads, so the pattern-aware forecast sets the rate instead.
export function usageStats(moves: Move[], now: Date = new Date()): Usage {
  const issues = moves.filter((m) => isIssue(m) && m.qty < 0);
  const lastIssue = issues.reduce<Date | null>((latest, m) => (!latest || m.created_at > latest ? m.created_at : latest), null);
  const first = moves.reduce<Date | null>((min, m) => (!min || m.created_at < min ? m.created_at : min), null);
  const base = { issued90: 0, activeDays: WINDOW, lastIssueAt: lastIssue };
  if (!first || issues.length === 0) return { ...base, avgDaily: 0, stdDaily: 0, pattern: "idle", confidence: "—" };

  const { issued, empty } = dailyIssued(moves, now);
  const counted = issued.filter((_, i) => !empty[i]);
  const recent = issued.slice(-RECENT).filter((_, i) => !empty[WINDOW - RECENT + i]);
  const avg90 = mean(counted);
  const avg30 = recent.length ? mean(recent) : avg90;
  const weighted = RECENT_WEIGHT * avg30 + (1 - RECENT_WEIGHT) * avg90;
  const f = forecast(issues, first, now);
  return {
    avgDaily: f.pattern === "steady" ? weighted : f.rate,
    stdDaily: spread(counted),
    pattern: f.pattern,
    confidence: f.conf,
    issued90: issued.reduce((a, v) => a + v, 0),
    activeDays: Math.max(1, counted.length),
    lastIssueAt: lastIssue,
  };
}
