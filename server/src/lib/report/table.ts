export type ColType = "text" | "int" | "decimal" | "money" | "pct" | "date" | "datetime";
export type Cell = string | number | null;

export interface Col {
  key: string;
  label: string;
  type: ColType;
}

export interface Fact {
  label: string;
  value: Cell;
  type: ColType;
  /** A short line under the figure, e.g. "85.1% of use". */
  note?: string;
}

export interface ChartPoint {
  label: string;
  value: number;
}

export interface ReportChart {
  kind: "bar" | "donut";
  title: string;
  unit: "money" | "int" | "pct";
  points: ChartPoint[];
}

/** One report as a plain table. The screen, the Excel file, the PDF and the CSV are all drawn from this. */
export interface ReportTable {
  id: string;
  title: string;
  /** The stretch the figures cover; absent for reports that describe the shelf as it is now. */
  period?: { from: string; to: string; label: string };
  columns: Col[];
  rows: Record<string, Cell>[];
  /** A closing row, for example the total value. */
  totals?: Record<string, Cell>;
  facts: Fact[];
  chart?: ReportChart;
  /** The number of rows the report has, when the screen shows fewer. */
  total: number;
}

export type PeriodPreset = "month" | "last-month" | "quarter" | "year" | "custom";
export interface RangeQuery {
  period?: PeriodPreset;
  from?: string;
  to?: string;
}
export interface Range {
  from: Date;
  /** Exclusive: midnight after the last day. */
  to: Date;
  label: string;
}

const DAY_MS = 86_400_000;
const fmt = (d: Date): string => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Dates are the server's local days, which is shop time, like the dashboard.
const localDay = (iso: string): Date => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

/** The financial year runs April to March. */
function financialYearStart(now: Date): Date {
  return new Date(now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1, 3, 1);
}

export function resolveRange(q: RangeQuery, now: Date = new Date()): Range {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  switch (q.period ?? "month") {
    case "last-month": {
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return { from, to: month, label: from.toLocaleDateString("en-IN", { month: "long", year: "numeric" }) };
    }
    case "quarter": {
      const from = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
      return { from, to: tomorrow, label: "This quarter" };
    }
    case "year": {
      const from = financialYearStart(now);
      return { from, to: tomorrow, label: `Financial year ${from.getFullYear()}-${String(from.getFullYear() + 1).slice(2)}` };
    }
    case "custom": {
      const from = localDay(q.from ?? "");
      const last = localDay(q.to ?? "");
      const to = new Date(last.getTime() + DAY_MS);
      return { from, to, label: `${fmt(from)} to ${fmt(last)}` };
    }
    default:
      return { from: month, to: tomorrow, label: "This month" };
  }
}

export const periodOf = (r: Range): { from: string; to: string; label: string } => ({
  from: dayKey(r.from),
  to: dayKey(new Date(r.to.getTime() - DAY_MS)),
  label: r.label,
});
