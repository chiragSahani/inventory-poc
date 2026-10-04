import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

// Default: no session cookie, so the silent refresh signs the user out.
export const server = setupServer(
  http.post("/api/auth/refresh", () => HttpResponse.json({ error: "No session" }, { status: 401 })),
  http.post("/api/auth/logout", () => new HttpResponse(null, { status: 204 })),
  // The app shell counts invoices to review for the sidebar and the bell. Tests that care override it.
  http.get("/api/invoices", () =>
    HttpResponse.json({
      success: true,
      data: [],
      error: null,
      meta: { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } },
    }),
  ),
);
