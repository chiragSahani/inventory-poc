import { http, HttpResponse } from "msw";
import { server } from "./server";
import type { CountDetail, CountLine, CountRow, DueClass } from "../lib/stockCounts";

const ok = (data: unknown, meta: unknown = null): Response => HttpResponse.json({ success: true, data, error: null, meta });

export const line = (sku: string, name: string, over: Partial<CountLine> = {}): CountLine => ({ sku, name, rack: "R1", counted: null, ...over });

export const count = (over: Partial<CountDetail> = {}): CountDetail => ({
  id: "CNT-001",
  name: "Location R1 · 5 Oct",
  scope: { type: "location", value: "R1" },
  status: "open",
  createdAt: "2026-10-05T06:00:00.000Z",
  lineCount: 3,
  countedCount: 0,
  accuracyPct: null,
  lines: [line("SP-1", "Brake pad set"), line("SP-2", "Oil filter"), line("SP-3", "Fan belt", { rack: "R2" })],
  ...over,
});

const row = (c: CountDetail): CountRow => {
  const { lines: _lines, ...rest } = c;
  void _lines;
  return rest;
};

const dashboardSummary = http.get("/api/dashboard/summary", () =>
  ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 3, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 }),
);

export function serveList(items: CountDetail[], due: DueClass[] = []): void {
  server.use(
    dashboardSummary,
    http.get("/api/stock-counts", () => ok(items.map(row), { page: 1, limit: items.length, total: items.length, due })),
    http.get("/api/parts", () => ok([], { page: 1, limit: 1, total: 0, counts: { all: 0, unprinted: 0, low: 0, out: 0 }, categories: ["Brakes", "Filters"] })),
  );
}

export function serveCount(c: CountDetail): { saved: { sku: string; counted: number }[]; actions: string[] } {
  const seen = { saved: [] as { sku: string; counted: number }[], actions: [] as string[] };
  server.use(
    dashboardSummary,
    http.get("/api/stock-counts/:id", () => ok(c)),
    http.put("/api/stock-counts/:id/lines/:sku", async ({ params, request }) => {
      const body = (await request.json()) as { counted: number };
      seen.saved.push({ sku: String(params.sku), counted: body.counted });
      const l = c.lines.find((x) => x.sku === params.sku) as CountLine;
      return ok({ ...l, counted: body.counted, expected: 10, variance: body.counted - 10, valueDelta: (body.counted - 10) * 50 });
    }),
    http.post("/api/stock-counts/:id/:action", ({ params }) => {
      seen.actions.push(String(params.action));
      return ok(c);
    }),
  );
  return seen;
}
