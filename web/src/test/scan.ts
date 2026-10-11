import { http, HttpResponse } from "msw";
import { server } from "./server";
import { failure } from "./dashboard";
import type { MyMovement, ScanPart } from "../lib/scan";

export const part = (overrides: Partial<ScanPart> = {}): ScanPart => ({
  sku: "SP-0001",
  name: "Brake pad set, front",
  rack: "R2-B4",
  category: "Brakes",
  onHand: 10,
  reorderAt: 4,
  pendingRequests: [],
  ...overrides,
});
export const ok = (data: unknown, meta: unknown = null): Response => HttpResponse.json({ success: true, data, error: null, meta });

export interface Seen {
  issued: unknown[];
  /** What POST /api/customers received. */
  customers: unknown[];
  receipts: unknown[];
  cancelled: string[];
  /** What GET /api/movements?by=me returns: POSTs add to it and undo removes from it. */
  rows: MyMovement[];
}

export const todayRow = (overrides: Partial<MyMovement> = {}): MyMovement => ({
  id: "R-0001",
  kind: "issued",
  pending: false,
  sku: "SP-0001",
  partName: "Brake pad set, front",
  who: "Rahul Verma",
  qty: 2,
  at: new Date().toISOString(),
  ...overrides,
});

export function serve(found: ScanPart | null = part()): Seen {
  const seen: Seen = { issued: [], customers: [], receipts: [], cancelled: [], rows: [] };
  server.use(
    http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })),
    http.get("/api/parts/by-code/:code", ({ params }) =>
      found && String(params.code).toUpperCase() === found.sku ? ok(found) : failure(`No part has the code ${String(params.code)}.`, 404),
    ),
    http.get("/api/customers", () => ok([{ id: "c1", name: "Rahul Verma", createdAt: "2026-10-01T00:00:00.000Z" }], { page: 1, limit: 100, total: 1 })),
    http.get("/api/suppliers", () => ok([{ id: "v1", name: "Lohia Corp", leadDays: 7, blacklisted: false }], { page: 1, limit: 100, total: 1 })),
    http.post("/api/customers", async ({ request }) => {
      const body = (await request.json()) as { name: string };
      seen.customers.push(body);
      return HttpResponse.json({ success: true, data: { id: "c-new", ...body, createdAt: "2026-10-11T00:00:00.000Z" }, error: null, meta: null }, { status: 201 });
    }),
    http.get("/api/movements", () => ok(seen.rows, { page: 1, limit: 50, total: seen.rows.length })),
    http.post("/api/issue-requests", async ({ request }) => {
      const body = (await request.json()) as { qty: number; kind?: string; customerId?: string };
      if (body.kind === "receive") seen.receipts.push(body);
      else seen.issued.push(body);
      seen.rows.unshift(todayRow({ qty: body.qty, who: body.customerId === "c1" ? "Rahul Verma" : "New Customer" }));
      return ok({ id: "R-0001", status: "approved", partName: "Brake pad set, front", message: "ok" });
    }),
    http.post("/api/issue-requests/:id/undo", ({ params }) => {
      seen.cancelled.push(String(params.id));
      seen.rows = seen.rows.filter((r) => r.id !== params.id);
      return ok({ id: params.id, status: "cancelled", message: "ok" });
    }),
    http.post("/api/parts/:sku/moves", async ({ request }) => {
      const body = (await request.json()) as { qty: number };
      seen.rows.unshift(todayRow({ id: "mv1", kind: "received", who: "you", qty: body.qty }));
      return ok({ id: "mv1", sku: "SP-0001", onHand: 34 });
    }),
    http.post("/api/parts/:sku/moves/:id/undo", ({ params }) => {
      seen.rows = seen.rows.filter((r) => r.id !== params.id);
      return ok({ id: params.id, sku: params.sku, onHand: 10, message: "Undone." });
    }),
  );
  return seen;
}
