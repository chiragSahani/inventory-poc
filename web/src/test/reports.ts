import { http, HttpResponse } from "msw";
import { server } from "./server";
import type { ReportInfo, ReportTable } from "../lib/reports";

const ok = (data: unknown, meta: unknown = null): Response => HttpResponse.json({ success: true, data, error: null, meta });

export const INFOS: ReportInfo[] = [
  { id: "valuation", title: "Stock valuation", about: "What the stock on the shelf is worth.", group: "Stock", period: false },
  { id: "consumption", title: "Consumption", about: "What was used in a stretch.", group: "Use", period: true },
  { id: "movements", title: "Stock movements", about: "The full record of what changed.", group: "Audit", period: true },
];

export const valuation: ReportTable = {
  id: "valuation",
  title: "Stock valuation",
  columns: [
    { key: "sku", label: "Code", type: "text" },
    { key: "name", label: "Part", type: "text" },
    { key: "onHand", label: "On hand", type: "int" },
    { key: "unitCost", label: "Average cost", type: "money" },
    { key: "value", label: "Value", type: "money" },
  ],
  rows: [
    { sku: "SP-2", name: "Oil filter", onHand: 19, unitCost: 50, value: 950 },
    { sku: "SP-1", name: "Brake pad set", onHand: 2, unitCost: 100, value: 200 },
    { sku: "SP-9", name: "Loose washer", onHand: 0, unitCost: null, value: 0 },
  ],
  totals: { name: "Total", onHand: 21, value: 1150 },
  facts: [
    { label: "Stock value", value: 1150, type: "money" },
    { label: "Parts in stock", value: 2, type: "int" },
    { label: "Out of stock", value: 1, type: "int" },
  ],
  chart: { kind: "bar", title: "Value by category", unit: "money", points: [{ label: "Filters", value: 950 }, { label: "Brakes", value: 200 }] },
  total: 3,
};

export const consumption = (over: Partial<ReportTable> = {}): ReportTable => ({
  id: "consumption",
  title: "Consumption",
  period: { from: "2026-10-01", to: "2026-10-05", label: "This month" },
  columns: [
    { key: "name", label: "Part", type: "text" },
    { key: "units", label: "Units used", type: "int" },
    { key: "value", label: "Value used", type: "money" },
  ],
  rows: [{ name: "Brake pad set", units: 8, value: 800 }],
  facts: [
    { label: "Value used", value: 800, type: "money" },
    { label: "Units used", value: 8, type: "int" },
    { label: "Against the period before", value: null, type: "pct" },
  ],
  total: 1,
  ...over,
});

/** Serves the report list and one report; `seen` records each request's query string and each file asked for. */
export function serveReports(table: ReportTable | ((q: URLSearchParams) => ReportTable)): { queries: string[]; files: string[] } {
  const seen = { queries: [] as string[], files: [] as string[] };
  server.use(
    http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 3, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })),
    http.get("/api/stock-counts/summary", () => ok({ lastCountAt: null, accuracyPct: null, open: 0 })),
    http.get("/api/parts", () => ok([], { page: 1, limit: 1, total: 0, counts: { all: 0, unprinted: 0, low: 0, out: 0 }, categories: ["Brakes", "Filters"] })),
    http.get("/api/reports", () => ok(INFOS)),
    http.get("/api/reports/:id/export", ({ request, params }) => {
      const url = new URL(request.url);
      seen.files.push(`${String(params.id)}:${url.searchParams.get("format")}`);
      return new HttpResponse("data", { headers: { "Content-Type": "application/octet-stream" } });
    }),
    http.get("/api/reports/:id", ({ request }) => {
      const url = new URL(request.url);
      seen.queries.push(url.search);
      return ok(typeof table === "function" ? table(url.searchParams) : table);
    }),
  );
  return seen;
}
