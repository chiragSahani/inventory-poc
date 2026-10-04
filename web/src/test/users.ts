import { http, HttpResponse } from "msw";
import { server } from "./server";
import type { UserRow } from "../lib/users";

export const userRow = (id: string, overrides: Partial<UserRow> = {}): UserRow => ({
  id,
  name: `User ${id}`,
  email: `${id}@x.in`,
  role: "store",
  status: "active",
  lastActiveAt: null,
  ...overrides,
});

const envelope = (data: unknown, meta: unknown = null): Response => HttpResponse.json({ success: true, data, error: null, meta });

export interface UsersSeen {
  asked: string[];
  invites: unknown[];
  patches: unknown[];
  resends: string[];
}

// GET /api/users answers with `rows` (filtered by role) and the counts; writes are recorded.
export function serveUsers(rows: UserRow[] = [userRow("u1", { name: "Asha", role: "admin" })]): UsersSeen {
  const seen: UsersSeen = { asked: [], invites: [], patches: [], resends: [] };
  server.use(
    http.get("/api/users", ({ request }) => {
      const search = new URL(request.url).searchParams;
      seen.asked.push(`?${search}`);
      const role = search.get("role");
      const items = role ? rows.filter((r) => r.role === role) : rows;
      const totals = {
        all: rows.length,
        manager: rows.filter((r) => r.role === "manager").length,
        store: rows.filter((r) => r.role === "store").length,
      };
      return envelope(items, { page: 1, limit: items.length, total: items.length, totals });
    }),
    http.post("/api/users/invite", async ({ request }) => {
      const body = (await request.json()) as { name: string; email: string; role: string };
      seen.invites.push(body);
      if (body.email === "taken@x.in") {
        return HttpResponse.json(
          { success: false, data: null, error: { code: "EMAIL_TAKEN", message: "Someone already uses this email." }, meta: null },
          { status: 409 },
        );
      }
      return envelope(userRow("new", { ...body, role: body.role as UserRow["role"], status: "invited" }));
    }),
    http.post("/api/users/:id/resend", ({ params }) => {
      seen.resends.push(String(params.id));
      return envelope({ message: "Invite sent again." });
    }),
    http.patch("/api/users/:id", async ({ params, request }) => {
      const body = (await request.json()) as object;
      seen.patches.push({ id: params.id, ...body });
      const user = rows.find((r) => r.id === params.id) ?? userRow(String(params.id));
      return envelope({ user, message: `${user.name} is disabled and signed out.` });
    }),
  );
  return seen;
}
