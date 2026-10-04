import { http, HttpResponse } from "msw";
import { server } from "./server";
import { session } from "./utils";
import type { Part, PartsPage } from "../lib/parts";
import type { Role } from "../lib/auth";

export const part = (overrides: Partial<Part> = {}): Part => ({
  sku: "SP-0001",
  name: "Ball bearing 6205",
  partNo: "BRG-6205",
  rack: "R2-B4",
  onHand: 12,
  printedAt: null,
  ...overrides,
});

const level = (p: Part): "out" | "low" | "ok" => {
  if (p.onHand <= 0) return "out";
  return p.onHand <= (p.minStock ?? 0) ? "low" : "ok";
};

// Counts are worked out from `items`, like the server does for the whole list.
export const listOf = (items: Part[], total = items.length, page = 1, categories: string[] = []): PartsPage => ({
  items,
  total,
  page,
  limit: 25,
  counts: {
    all: total,
    unprinted: items.filter((p) => !p.printedAt).length,
    low: items.filter((p) => level(p) === "low").length,
    out: items.filter((p) => level(p) === "out").length,
  },
  categories,
});

export function signIn(role: Role): void {
  server.use(
    http.post("/api/auth/refresh", () =>
      HttpResponse.json({ success: true, data: session(role), error: null, meta: null }),
    ),
  );
}

// Records each request to GET /api/parts (search string) and answers with `body`.
export function serveList(body: PartsPage | ((search: URLSearchParams) => PartsPage)): string[] {
  const seen: string[] = [];
  server.use(
    http.get("/api/parts", ({ request }) => {
      const search = new URL(request.url).searchParams;
      seen.push(`?${search}`);
      return HttpResponse.json(typeof body === "function" ? body(search) : body);
    }),
  );
  return seen;
}

export function servePart(p: Part): void {
  server.use(
    http.get("/api/parts/:sku", () => HttpResponse.json(p)),
    http.get(
      "/api/parts/:sku/qr.svg",
      () =>
        new HttpResponse("<svg xmlns='http://www.w3.org/2000/svg'/>", {
          headers: { "Content-Type": "image/svg+xml" },
        }),
    ),
  );
}
