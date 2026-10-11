import { http, HttpResponse } from "msw";
import { server } from "./server";
import type { RequestRow, RequestsPage } from "../lib/requests";

const minutesAgo = (m: number): string => new Date(Date.now() - m * 60_000).toISOString();

// Stock out names its customer, and `mechanic` carries the same name.
export const row = (id: string, overrides: Partial<RequestRow> = {}): RequestRow => {
  const made = base(id, overrides);
  return made.kind === "issue" && !made.customer ? { ...made, customer: { id: `c-${made.mechanic}`, name: made.mechanic } } : made;
};

const base = (id: string, overrides: Partial<RequestRow>): RequestRow => ({
  id,
  sku: "SP-0001",
  partName: "Brake pad set, front",
  mechanic: "Rahul Verma",
  kind: "issue",
  qty: 2,
  createdAt: minutesAgo(120),
  approvedBy: [],
  status: "pending",
  onHand: 10,
  reorderAt: 4,
  onOrder: false,
  requestedById: "u-store",
  requestedByRole: "store",
  ...overrides,
});

export const page = (items: RequestRow[], overrides: Partial<RequestsPage> = {}): RequestsPage => ({
  items,
  total: items.length,
  page: 1,
  limit: 25,
  totals: { pending: items.length, approved: 3, declined: 1, all: items.length + 4 },
  mechanics: ["Imran Khan", "Rahul Verma"],
  ...overrides,
});

const summary = {
  pendingRequests: 3,
  oldestPendingAt: minutesAgo(180),
  lowStock: 0,
  outOfStock: 0,
  parts: 9,
  categories: 2,
  labelsToPrint: 0,
  newPartsForLabels: 0,
};

// Answers GET /api/requests with `body` (or whatever a function returns) and records each query string.
export function serveRequests(body: RequestsPage | ((search: URLSearchParams) => RequestsPage)): string[] {
  const seen: string[] = [];
  server.use(
    http.get("/api/dashboard/summary", () => HttpResponse.json({ success: true, data: summary, error: null, meta: null })),
    http.get("/api/requests", ({ request }) => {
      const search = new URL(request.url).searchParams;
      seen.push(`?${search}`);
      const data = typeof body === "function" ? body(search) : body;
      const { items, ...meta } = data;
      return HttpResponse.json({ success: true, data: items, error: null, meta });
    }),
  );
  return seen;
}
