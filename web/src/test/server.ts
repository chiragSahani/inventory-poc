import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

// Default: no session cookie, so the silent refresh signs the user out.
export const server = setupServer(
  http.post("/api/auth/refresh", () => HttpResponse.json({ error: "No session" }, { status: 401 })),
  http.post("/api/auth/logout", () => new HttpResponse(null, { status: 204 })),
);
