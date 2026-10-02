import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { session } from "../test/utils";
import { api, getAccessToken, startSession } from "./auth";

function ok(
  role: "admin",
  accessToken: string,
): {
  success: true;
  data: ReturnType<typeof session>;
  error: null;
  meta: null;
} {
  return { success: true, data: session(role, accessToken), error: null, meta: null };
}

function countCalls(): { me: string[]; refresh: number } {
  const calls = { me: [] as string[], refresh: 0 };
  server.events.on("request:start", ({ request }) => {
    if (request.url.endsWith("/api/auth/refresh")) calls.refresh += 1;
    if (request.url.endsWith("/api/me")) calls.me.push(request.headers.get("Authorization") ?? "");
  });
  return calls;
}

describe("api", () => {
  it("should refresh once and retry once with the new token when a call gets a 401", async () => {
    startSession(session("admin", "old"));
    server.use(
      http.get("/api/me", ({ request }) =>
        request.headers.get("Authorization") === "Bearer new"
          ? HttpResponse.json({ id: "u1", name: "Asha", role: "admin" })
          : new HttpResponse(null, { status: 401 }),
      ),
      http.post("/api/auth/refresh", () => HttpResponse.json(ok("admin", "new"))),
    );
    const calls = countCalls();
    const res = await api("/api/me");
    expect(res.status).toBe(200);
    expect(calls).toEqual({ me: ["Bearer old", "Bearer new"], refresh: 1 });
    expect(getAccessToken()).toBe("new");
  });

  it("should sign out without retrying when the refresh fails", async () => {
    startSession(session("admin", "old"));
    server.use(http.get("/api/me", () => new HttpResponse(null, { status: 401 })));
    const calls = countCalls();
    const res = await api("/api/me");
    expect(res.status).toBe(401);
    expect(calls).toEqual({ me: ["Bearer old"], refresh: 1 });
    expect(getAccessToken()).toBeNull();
  });

  it("should sign out without a second refresh when the retry still gets a 401", async () => {
    startSession(session("admin", "old"));
    server.use(
      http.get("/api/me", () => new HttpResponse(null, { status: 401 })),
      http.post("/api/auth/refresh", () => HttpResponse.json(ok("admin", "new"))),
    );
    const calls = countCalls();
    await api("/api/me");
    expect(calls.refresh).toBe(1);
    expect(calls.me).toHaveLength(2);
    expect(getAccessToken()).toBeNull();
  });

  it("should share one refresh when two calls get a 401 at the same time", async () => {
    startSession(session("admin", "old"));
    server.use(
      http.get("/api/me", ({ request }) =>
        request.headers.get("Authorization") === "Bearer new"
          ? HttpResponse.json({})
          : new HttpResponse(null, { status: 401 }),
      ),
      http.post("/api/auth/refresh", () => HttpResponse.json(ok("admin", "new"))),
    );
    const calls = countCalls();
    await Promise.all([api("/api/me"), api("/api/me")]);
    expect(calls.refresh).toBe(1);
  });
});
