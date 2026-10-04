import type { Pattern } from "../forecast/forecast.js";
import { DAY_MS, type MovementClass } from "./types.js";

interface MovementInput {
  lastIssueAt: Date | null;
  /** The part's first movement of any kind. */
  firstMoveAt: Date | null;
  pattern: Pattern;
  now: Date;
  deadDays?: number;
}

// Dead: nothing issued for the dead-stock threshold (180 days unless changed), counting from the first
// stock if it was never issued. Fast: used steadily or more and more. Everything else is slow.
export function classifyMovement({ lastIssueAt, firstMoveAt, pattern, now, deadDays = 180 }: MovementInput): MovementClass {
  const since = lastIssueAt ?? firstMoveAt;
  if (since && now.getTime() - since.getTime() > deadDays * DAY_MS) return "dead";
  return pattern === "steady" || pattern === "rising" ? "fast" : "slow";
}
