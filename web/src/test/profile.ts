import { http, HttpResponse } from "msw";
import { server } from "./server";
import type { Notifications, Profile, Services, Session, StoreSettings } from "../lib/profile";

const envelope = (data: unknown, meta: unknown = null): Response => HttpResponse.json({ success: true, data, error: null, meta });
export const failure = (message: string, status = 400): Response => HttpResponse.json({ success: false, data: null, error: { code: "ERR", message }, meta: null }, { status });

export const profile = (over: Partial<Profile> = {}): Profile => ({
  id: "u1",
  firstName: "Asha",
  lastName: "Rao",
  name: "Asha Rao",
  email: "asha.rao@accretion.test",
  phone: "9800000001",
  jobTitle: null,
  role: "manager",
  joinedAt: "2026-09-12T08:00:00.000Z",
  hasAvatar: false,
  preferences: { numberFormat: "indian", scanMode: "issue", sound: true, sidebar: "remember", density: "comfortable" },
  twoStep: false,
  signIn: { at: new Date().toISOString(), device: "Chrome on Windows" },
  ...over,
});

export const notifications = (over: Partial<Notifications> = {}): Notifications => ({
  inApp: { request_created: true, low_stock: true, out_of_stock: true, invoice_arrived: true, po_overdue: true, request_decided: true },
  dailySummary: "off",
  ...over,
});

export const session = (over: Partial<Session> = {}): Session => ({
  id: "fam-1",
  device: "Chrome on Windows",
  kind: "desktop",
  ip: "103.21.4.9",
  signedInAt: new Date(Date.now() - 3_600_000).toISOString(),
  lastActiveAt: new Date().toISOString(),
  current: true,
  ...over,
});

export const store = (over: Partial<StoreSettings> = {}): StoreSettings => ({
  name: "Accretion Industries",
  gstin: "09ABCDE1234F1Z5",
  address: "Kashipur, Uttarakhand",
  deadStockDays: 180,
  serviceLevel: 95,
  ...over,
});

export const services = (over: Partial<Services["mailbox"]> = {}): Services => ({
  mailbox: { configured: true, connected: true, lastCheckedAt: new Date(Date.now() - 120_000).toISOString(), error: null, address: "invoices@accretion.test", ...over },
});

export interface Person {
  id: string;
  name: string;
  email: string | null;
  role: "admin" | "manager" | "store";
  status: "active" | "invited" | "disabled";
  lastActiveAt: string | null;
}

export const person = (over: Partial<Person> = {}): Person => ({ id: "u9", name: "Imran Khan", email: "imran@accretion.test", role: "manager", status: "active", lastActiveAt: null, ...over });

export interface Sent {
  profile: unknown[];
  notifications: unknown[];
  password: unknown[];
  signedOut: string[];
  signedOutOthers: number;
  store: unknown[];
  transfer: unknown[];
  deleted: number;
  avatar: { uploaded: number; removed: number };
  mailboxChecks: number;
}

export interface Served {
  profile: Profile;
  notifications: Notifications;
  sessions: Session[];
  store: StoreSettings;
  services: Services;
  people: Person[];
}

/** Serves the profile endpoints and records what was sent. Anything in `over` replaces the default answer. */
export function serveProfile(over: Partial<Served> = {}): Sent {
  const sent: Sent = { profile: [], notifications: [], password: [], signedOut: [], signedOutOthers: 0, store: [], transfer: [], deleted: 0, avatar: { uploaded: 0, removed: 0 }, mailboxChecks: 0 };
  const served: Served = {
    profile: profile(),
    notifications: notifications(),
    sessions: [session()],
    store: store(),
    services: services(),
    people: [person({ id: "u1", name: "Asha Rao", role: "admin" }), person()],
    ...over,
  };
  server.use(
    http.get("/api/me", () => envelope(served.profile)),
    http.patch("/api/me", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      sent.profile.push(body);
      const prefs = body.preferences as Partial<Profile["preferences"]> | undefined;
      const next = {
        ...served.profile,
        ...(body.firstName ? { firstName: String(body.firstName) } : {}),
        ...(body.lastName ? { lastName: String(body.lastName) } : {}),
        ...("phone" in body ? { phone: body.phone === null ? null : String(body.phone) } : {}),
        ...("jobTitle" in body ? { jobTitle: body.jobTitle === null ? null : String(body.jobTitle) } : {}),
        preferences: { ...served.profile.preferences, ...prefs },
      };
      served.profile = { ...next, name: `${next.firstName} ${next.lastName}`.trim() };
      return envelope(served.profile);
    }),
    http.get("/api/me/notifications", () => envelope(served.notifications)),
    http.patch("/api/me/notifications", async ({ request }) => {
      const body = (await request.json()) as { inApp?: Record<string, boolean>; dailySummary?: Notifications["dailySummary"] };
      sent.notifications.push(body);
      served.notifications = { inApp: { ...served.notifications.inApp, ...body.inApp }, dailySummary: body.dailySummary ?? served.notifications.dailySummary };
      return envelope(served.notifications);
    }),
    http.get("/api/me/sessions", () => envelope(served.sessions)),
    http.delete("/api/me/sessions/:id", ({ params }) => {
      sent.signedOut.push(String(params.id));
      served.sessions = served.sessions.filter((s) => s.id !== params.id);
      return envelope({ signedOut: true });
    }),
    http.delete("/api/me/sessions", () => {
      sent.signedOutOthers += 1;
      served.sessions = served.sessions.filter((s) => s.current);
      return envelope({ signedOut: true });
    }),
    http.get("/api/store", () => envelope(served.store)),
    http.put("/api/store", async ({ request }) => {
      const body = (await request.json()) as StoreSettings;
      sent.store.push(body);
      served.store = body;
      return envelope(body);
    }),
    http.get("/api/store/services", () => envelope(served.services)),
    http.get("/api/users", () => envelope({ items: served.people, totals: { all: served.people.length, manager: 1, store: 0 } })),
    http.post("/api/me/transfer-admin", async ({ request }) => {
      sent.transfer.push(await request.json());
      return envelope({ transferred: true });
    }),
    http.delete("/api/me", () => {
      sent.deleted += 1;
      return envelope({ deleted: true });
    }),
    http.get("/api/me/avatar", () => new HttpResponse(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "image/webp" } })),
    http.post("/api/me/avatar", () => {
      sent.avatar.uploaded += 1;
      return envelope({ saved: true });
    }),
    http.delete("/api/me/avatar", () => {
      sent.avatar.removed += 1;
      return envelope({ removed: true });
    }),
    http.post("/api/invoices/mailbox/check", () => {
      sent.mailboxChecks += 1;
      return envelope({ mails: 2, added: 1, duplicates: 0, unreadable: 0, message: "Read 2 mails and added 1 invoice." });
    }),
    http.post("/api/me/password", async ({ request }) => {
      sent.password.push(await request.json());
      return envelope({ changed: true });
    }),
  );
  return sent;
}
