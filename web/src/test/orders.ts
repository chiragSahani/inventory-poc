import { http, HttpResponse } from "msw";
import { server } from "./server";
import type { PoList, PoStatus, PurchaseOrder } from "../lib/purchaseOrders";

export const order = (overrides: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: "PO-001",
  supplierId: "v1",
  supplierName: "Bosch India",
  status: "sent",
  overdue: false,
  lines: [
    { sku: "SP-0001", name: "Brake pad set", qty: 4, receivedQty: 1, rate: 250, gstRate: 18 },
    { sku: "SP-0002", name: "Oil filter", qty: 2, receivedQty: 0, rate: 100 },
  ],
  totals: { subtotal: 1200, gst: 180, total: 1380 },
  expectedOn: "2026-10-20",
  orderedAt: "2026-10-01T00:00:00.000Z",
  createdAt: "2026-09-30T00:00:00.000Z",
  ...overrides,
});

const ok = (data: unknown, meta: unknown = null): Response => HttpResponse.json({ success: true, data, error: null, meta });

export function listOf(items: PurchaseOrder[]): PoList {
  const count = (s: PoStatus): number => items.filter((o) => o.status === s).length;
  return {
    items,
    total: items.length,
    totals: {
      all: items.length,
      draft: count("draft"),
      sent: count("sent"),
      partly: count("partly"),
      received: count("received"),
      cancelled: count("cancelled"),
      overdue: items.filter((o) => o.overdue).length,
    },
  };
}

// Answers the order list from `items`, filtering by status like the server does, and records what was asked.
export function serveOrders(items: PurchaseOrder[]): string[] {
  const seen: string[] = [];
  server.use(
    http.get("/api/purchase-orders", ({ request }) => {
      const params = new URL(request.url).searchParams;
      seen.push(`?${params}`);
      const status = params.get("status");
      const shown = items.filter((o) => (status === "overdue" ? o.overdue : !status || o.status === status));
      const { totals } = listOf(items);
      return ok(shown, { page: 1, limit: 100, total: shown.length, totals });
    }),
    http.get("/api/suppliers", () => ok([{ id: "v1", name: "Bosch India", leadDays: 5, blacklisted: false }], { page: 1, limit: 100, total: 1 })),
    http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })),
  );
  return seen;
}

export function serveOrder(po: PurchaseOrder): void {
  server.use(
    http.get("/api/purchase-orders/:id", ({ params }) => (params.id === po.id ? ok(po) : ok(null))),
    http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })),
  );
}
