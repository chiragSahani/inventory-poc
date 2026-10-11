import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { fetchBlob, getJson } from "./http";
import { canSeeMoney } from "./auth";
import { formatDate, formatNumber, formatRupees } from "./format";

export type ColType = "text" | "int" | "decimal" | "money" | "pct" | "date" | "datetime";
export type Cell = string | number | null;
export type ExportFormat = "xlsx" | "pdf" | "csv";

export interface ReportInfo {
  id: string;
  title: string;
  about: string;
  group: "Stock" | "Use" | "Buying" | "Audit";
  period: boolean;
}

export interface ReportTable {
  id: string;
  title: string;
  period?: { from: string; to: string; label: string };
  columns: { key: string; label: string; type: ColType }[];
  rows: Record<string, Cell>[];
  totals?: Record<string, Cell>;
  facts: { label: string; value: Cell; type: ColType; note?: string }[];
  chart?: { kind: "bar" | "donut"; title: string; unit: "money" | "int" | "pct"; points: { label: string; value: number }[] };
  total: number;
}

/** What the person chose on the page: period, dates and any report-specific filter. Empty means "not chosen". */
export type ReportParams = Record<string, string>;

export const GROUPS: ReportInfo["group"][] = ["Stock", "Use", "Buying", "Audit"];
export const GROUP_TEXT: Record<ReportInfo["group"], string> = {
  Stock: "What is on the shelf",
  Use: "What is used",
  Buying: "What is bought",
  Audit: "What changed and why",
};

export const PERIODS = [
  { value: "month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "quarter", label: "This quarter" },
  { value: "year", label: "This financial year" },
  { value: "custom", label: "Choose dates" },
];

export const MOVE_KINDS = [
  { value: "receive", label: "Received" },
  { value: "issue", label: "Issued" },
  { value: "return", label: "Returned" },
  { value: "adjust", label: "Adjustment" },
  { value: "reversal", label: "Undone" },
  { value: "count", label: "Stock count" },
  { value: "opening", label: "Opening stock" },
  { value: "transfer", label: "Transfer" },
];

const query = (params: ReportParams, extra: Record<string, string> = {}): string => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...extra })) if (v) search.set(k, v);
  return search.toString();
};

export const reportsOptions = () => queryOptions({ queryKey: ["reports", "list"], queryFn: async () => (await getJson<{ items: ReportInfo[] }>("/api/reports")).items });

// The server already leaves money out for non-owners; this keeps a stray money column from showing.
export function withoutMoney(t: ReportTable): ReportTable {
  if (canSeeMoney()) return t;
  const gone = new Set(t.columns.filter((c) => c.type === "money").map((c) => c.key));
  const rest = (r: Record<string, Cell>): Record<string, Cell> => Object.fromEntries(Object.entries(r).filter(([k]) => !gone.has(k)));
  const { chart, totals, ...keep } = t;
  return {
    ...keep,
    columns: t.columns.filter((c) => !gone.has(c.key)),
    rows: t.rows.map(rest),
    facts: t.facts.filter((f) => f.type !== "money"),
    ...(totals ? { totals: rest(totals) } : {}),
    ...(chart && chart.unit !== "money" ? { chart } : {}),
  };
}

export const reportOptions = (id: string, params: ReportParams, enabled = true) =>
  queryOptions({
    queryKey: ["reports", "one", id, params],
    queryFn: async () => withoutMoney(await getJson<ReportTable>(`/api/reports/${encodeURIComponent(id)}?${query(params)}`)),
    placeholderData: keepPreviousData,
    enabled,
  });

export const fetchReportFile = (id: string, params: ReportParams, format: ExportFormat): Promise<Blob> =>
  fetchBlob(`/api/reports/${encodeURIComponent(id)}/export?${query(params, { format })}`);

export function formatCell(value: Cell, type: ColType): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string" && type !== "date" && type !== "datetime") return value;
  switch (type) {
    case "money":
      return formatRupees(Number(value));
    case "pct":
      return `${value}%`;
    case "decimal":
      return String(Math.round(Number(value) * 10) / 10);
    case "int":
      return formatNumber(Number(value));
    case "date":
      return formatDate(String(value));
    case "datetime":
      return `${formatDate(String(value))}, ${new Date(String(value)).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
    default:
      return String(value);
  }
}

export const FILE_LABEL: Record<ExportFormat, string> = { xlsx: "Excel", pdf: "PDF", csv: "CSV" };

export const reportLink = (id: string): string => `/reports/${encodeURIComponent(id)}`;
