import { renderReport, type FileOut, type Format } from "../lib/report/export.js";
import { resolveRange, type ReportTable } from "../lib/report/table.js";
import type { Role } from "../types/auth.types.js";
import { AppError } from "../util/app-error.js";
import { maskFor, seesMoney } from "../util/money-mask.js";
import type { ReportQuery } from "../validators/report.validator.js";
import { consumptionReport, countVariancesReport, movementsReport } from "./report-activity.service.js";
import { purchasesReport, suppliersReport } from "./report-orders.service.js";
import { abcReport, deadSlowReport, reorderReport, valuationReport } from "./report-stock.service.js";

export type ReportGroup = "Stock" | "Use" | "Buying" | "Audit";

export interface ReportInfo {
  id: string;
  title: string;
  about: string;
  group: ReportGroup;
  /** Whether the figures cover a stretch of time, or the shelf as it is now. */
  period: boolean;
}

export const REPORTS: ReportInfo[] = [
  { id: "valuation", title: "Stock valuation", about: "What the stock on the shelf is worth, by part and by category.", group: "Stock", period: false },
  { id: "dead-slow", title: "Dead and slow stock", about: "Parts that are not moving, and the money tied up in them.", group: "Stock", period: false },
  { id: "abc", title: "ABC analysis", about: "Which few parts account for most of what you use.", group: "Stock", period: false },
  { id: "reorder", title: "Reorder suggestions", about: "What to order now, from which vendor, and about what it costs.", group: "Stock", period: false },
  { id: "consumption", title: "Consumption", about: "What was used in a stretch, by part, category, machine or mechanic.", group: "Use", period: true },
  { id: "purchases", title: "Purchase history", about: "Every order placed, what it cost and whether it arrived.", group: "Buying", period: true },
  { id: "suppliers", title: "Vendor performance", about: "Spend, how often vendors deliver on time, and how long they take.", group: "Buying", period: true },
  { id: "count-variances", title: "Stock count differences", about: "Where counted stock did not match the system, and what it was worth.", group: "Audit", period: true },
  { id: "movements", title: "Stock movements", about: "The full record of what came in, went out or was changed.", group: "Audit", period: true },
];

// Reports that are nothing but money; the rest lose their money columns for roles that cannot see it.
const MONEY_ONLY = new Set(["valuation", "purchases"]);

export const reportsFor = (role: Role): ReportInfo[] => (seesMoney(role) ? REPORTS : REPORTS.filter((r) => !MONEY_ONLY.has(r.id)));

export function assertReport(id: string, role: Role): void {
  if (!seesMoney(role) && MONEY_ONLY.has(id)) throw new AppError("FORBIDDEN", 403, "You don't have permission to do this.");
}

const SCREEN_ROWS = 500;
const FILE_ROWS = 50_000;

export async function buildReport(id: string, q: ReportQuery, full = false, now: Date = new Date()): Promise<ReportTable> {
  const range = resolveRange(q, now);
  switch (id) {
    case "valuation":
      return trim(await valuationReport(q), full);
    case "dead-slow":
      return trim(await deadSlowReport(q, now), full);
    case "abc":
      return trim(await abcReport(), full);
    case "reorder":
      return trim(await reorderReport(), full);
    case "consumption":
      return trim(await consumptionReport(range, q.by), full);
    case "purchases":
      return trim(await purchasesReport(range), full);
    case "suppliers":
      return trim(await suppliersReport(range, now), full);
    case "count-variances":
      return trim(await countVariancesReport(range), full);
    case "movements":
      return movementsReport(range, q, full ? FILE_ROWS : SCREEN_ROWS);
    default:
      throw new AppError("NOT_FOUND", 404, "That report doesn't exist.");
  }
}

// The screen shows the first rows; a file has them all.
function trim(t: ReportTable, full: boolean): ReportTable {
  return full || t.rows.length <= SCREEN_ROWS ? t : { ...t, rows: t.rows.slice(0, SCREEN_ROWS) };
}

export async function exportReport(id: string, q: ReportQuery, format: Format, role: Role): Promise<FileOut> {
  assertReport(id, role);
  return renderReport(maskFor(role, await buildReport(id, q, true)), format);
}
