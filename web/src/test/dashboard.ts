import { http, HttpResponse, type JsonBodyType } from "msw";
import { server } from "./server";
import type { PendingRequest, Summary } from "../lib/dashboard";
import type { Dashboard } from "../lib/insights";

export const summary = (overrides: Partial<Summary> = {}): Summary => ({
  pendingRequests: 2,
  oldestPendingAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  lowStock: 3,
  outOfStock: 1,
  parts: 1248,
  categories: 12,
  labelsToPrint: 5,
  newPartsForLabels: 4,
  ...overrides,
});

export const request = (id: string, overrides: Partial<PendingRequest> = {}): PendingRequest => ({
  id,
  sku: "SP-1",
  partName: "Brake pad set, front",
  mechanic: "Rahul Verma",
  qty: 2,
  createdAt: new Date(Date.now() - 25 * 60_000).toISOString(),
  approvedBy: [],
  ...overrides,
});


// What the insights endpoint answers for a month with some use in it.
export const dashboardData = (overrides: Partial<Dashboard> = {}): Dashboard => ({
  period: { key: "month", label: "This month", previousLabel: "last month", from: "2026-10-01T00:00:00.000Z", to: "2026-10-04T12:00:00.000Z" },
  kpis: {
    stockValue: { value: 1740000, deltaPct: 12, spark: [10, 11, 12, 12, 14, 15, 16, 17] },
    toReorder: { count: 7, out: 2, low: 5 },
    requests: { waiting: 2, oldestAt: new Date(Date.now() - 3 * 3_600_000).toISOString() },
    consumption: { value: 124800, previous: 100000, deltaPct: 24.8, bars: [{ label: "1 Oct", value: 40000 }, { label: "8 Oct", value: 84800 }] },
  },
  byCategory: [
    { category: "Brakes", current: 82000, previous: 60000 },
    { category: "Filters", current: 42800, previous: 40000 },
  ],
  health: { inStock: { parts: 6, value: 1240000 }, low: { parts: 5, value: 310000 }, out: { parts: 2, value: 0 }, notMoving: { parts: 1, value: 190000 } },
  runsOutSoonest: [
    { sku: "SP-0003", name: "Oil filter", onHand: 4, daysOfCover: 1.7, avgDailyUsage: 2.4, leadTimeDays: 6, suggestedOrderQty: 34, reason: "Using about 2.4 a day over the last 90 days; the supplier usually delivers in 6 days." },
  ],
  mostUsed: [
    { rank: 1, sku: "SP-0003", name: "Oil filter", category: "Filters", units: 62, value: 7316, trend: [3, 4, 2, 5, 6, 4, 7, 8], onHand: 4, daysOfCover: 1.7, reason: "Using about 2.4 a day over the last 90 days; the supplier usually delivers in 6 days." },
    { rank: 2, sku: "SP-0012", name: "Wiper blade", category: "Body", units: 0, value: 0, trend: [], onHand: 31, daysOfCover: null, reason: "" },
  ].slice(0, 1),
  filters: { categories: ["Brakes", "Filters"], mechanics: ["Rahul Verma"], machines: ["Press 4"] },
  computedAt: "2026-10-04T02:00:00.000Z",
  ...overrides,
});

const list = (items: unknown[], total = items.length): JsonBodyType => ({
  success: true,
  data: items as JsonBodyType,
  error: null,
  meta: { page: 1, limit: 4, total },
});
const one = (data: unknown): JsonBodyType => ({ success: true, data: data as JsonBodyType, error: null, meta: null });
export const failure = (message: string, status = 500): Response =>
  HttpResponse.json({ success: false, data: null, error: { code: "ERR", message }, meta: null }, { status });

interface Data {
  summary?: Summary;
  requests?: PendingRequest[];
  dashboard?: Dashboard;
}

export interface DashboardSeen {
  asked: string[];
}

export function serveDashboard(data: Data = {}): DashboardSeen {
  const seen: DashboardSeen = { asked: [] };
  const requests = data.requests ?? [request("R-1"), request("R-2", { partName: "Oil filter" })];
  server.use(
    http.get("/api/dashboard/summary", () => HttpResponse.json(one(data.summary ?? summary()))),
    http.get("/api/requests", () => HttpResponse.json(list(requests))),
    http.get("/api/insights/dashboard", ({ request: req }) => {
      seen.asked.push(new URL(req.url).search);
      return HttpResponse.json(one(data.dashboard ?? dashboardData()));
    }),
  );
  return seen;
}

export const decision = (outcome: string, status = "approved"): JsonBodyType =>
  one({ id: "R-1", status, outcome, message: `${outcome}` });
