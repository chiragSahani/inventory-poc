import { http, HttpResponse, type JsonBodyType } from "msw";
import { server } from "./server";
import type { InboxInvoice, LowStockPart, Movement, PendingRequest, Summary } from "../lib/dashboard";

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

export const lowPart: LowStockPart = { sku: "SP-9", name: "Fan belt", onHand: 0, reorderAt: 4 };
export const movement: Movement = {
  id: "m1",
  kind: "issued",
  sku: "SP-1",
  partName: "Oil filter",
  who: "Rahul Verma",
  qty: 2,
  at: new Date(Date.now() - 60_000).toISOString(),
};
export const invoice: InboxInvoice = {
  id: "i1",
  supplier: "Bosch India",
  number: "INV-2041",
  at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  kind: "proforma",
};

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
  low?: LowStockPart[];
  movements?: Movement[];
  invoices?: InboxInvoice[];
}

export function serveDashboard(data: Data = {}): void {
  const requests = data.requests ?? [request("R-1"), request("R-2", { partName: "Oil filter" })];
  server.use(
    http.get("/api/dashboard/summary", () => HttpResponse.json(one(data.summary ?? summary()))),
    http.get("/api/requests", () => HttpResponse.json(list(requests))),
    http.get("/api/stock/low", () => HttpResponse.json(list(data.low ?? [lowPart], 3))),
    http.get("/api/movements", () => HttpResponse.json(list(data.movements ?? [movement]))),
    http.get("/api/invoices", () => HttpResponse.json(list(data.invoices ?? [invoice]))),
  );
}

export const decision = (outcome: string, status = "approved"): JsonBodyType =>
  one({ id: "R-1", status, outcome, message: `${outcome}` });
