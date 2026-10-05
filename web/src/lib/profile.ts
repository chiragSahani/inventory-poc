import { queryOptions } from "@tanstack/react-query";
import type { Role } from "./auth";
import { getJson, sendJson } from "./http";

export type NumberFormat = "indian" | "international";
export type ScanMode = "issue" | "receive";
export type SidebarMode = "remember" | "expanded" | "collapsed";
export type Density = "comfortable" | "compact";
export type DailySummary = "off" | "08:00" | "18:00";

export interface Preferences {
  numberFormat: NumberFormat;
  scanMode: ScanMode;
  sound: boolean;
  sidebar: SidebarMode;
  density: Density;
}

export interface Profile {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
  role: Role;
  joinedAt: string;
  hasAvatar: boolean;
  preferences: Preferences;
  twoStep: boolean;
  signIn: { at: string; device: string } | null;
}

export const NOTIFY_ROWS = [
  { key: "request_created", label: "A mechanic requests a part", note: "When the store raises an issue request that needs your vote.", roles: ["admin", "manager"] },
  { key: "low_stock", label: "A part drops to its reorder level", note: "So you can order it before it runs out.", roles: ["admin", "manager"] },
  { key: "out_of_stock", label: "A part runs out of stock", note: "When the count reaches zero.", roles: ["admin", "manager", "store"] },
  { key: "invoice_arrived", label: "A new supplier invoice arrives", note: "From the invoice mailbox, ready to review.", roles: ["admin", "manager"] },
  { key: "po_overdue", label: "A purchase order is overdue", note: "When the expected date has passed.", roles: ["admin", "manager"] },
  { key: "request_decided", label: "Your request is approved or declined", note: "For the issue requests you raised.", roles: ["store"] },
] as const satisfies readonly { key: string; label: string; note: string; roles: readonly Role[] }[];

export type NotifyKey = (typeof NOTIFY_ROWS)[number]["key"];

export interface Notifications {
  inApp: Record<NotifyKey, boolean>;
  dailySummary: DailySummary;
}

export interface Session {
  id: string;
  device: string;
  kind: "desktop" | "mobile";
  ip: string | null;
  signedInAt: string;
  lastActiveAt: string;
  current: boolean;
}

export const PROFILE_KEY = ["me", "profile"] as const;
export const NOTIFICATIONS_KEY = ["me", "notifications"] as const;
export const SESSIONS_KEY = ["me", "sessions"] as const;

export const profileOptions = () => queryOptions({ queryKey: PROFILE_KEY, queryFn: () => getJson<Profile>("/api/me") });
export const notificationsOptions = () =>
  queryOptions({ queryKey: NOTIFICATIONS_KEY, queryFn: () => getJson<Notifications>("/api/me/notifications") });
export const sessionsOptions = () => queryOptions({ queryKey: SESSIONS_KEY, queryFn: () => getJson<{ items: Session[] }>("/api/me/sessions") });

export interface ProfileChanges {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  jobTitle?: string | null;
  preferences?: Partial<Preferences>;
}

export const saveProfile = (body: ProfileChanges): Promise<Profile> => sendJson("/api/me", "PATCH", body);
export const saveNotifications = (body: { inApp?: Partial<Record<NotifyKey, boolean>>; dailySummary?: DailySummary }): Promise<Notifications> =>
  sendJson("/api/me/notifications", "PATCH", body);
export const changePassword = (body: { current: string; next: string }): Promise<{ changed: boolean }> =>
  sendJson("/api/me/password", "POST", body);
export const signOutSession = async (id: string): Promise<void> => {
  await sendJson(`/api/me/sessions/${encodeURIComponent(id)}`, "DELETE", undefined);
};
export const signOutOthers = async (): Promise<void> => {
  await sendJson("/api/me/sessions", "DELETE", undefined);
};

// ---- Password rules, shown as a checklist while typing. The server checks them again and has a longer list of common passwords.

const COMMON = new Set(["password", "password1", "password123", "passw0rd", "qwerty", "qwerty123", "123456", "12345678", "123456789", "1234567890", "abc123", "iloveyou", "welcome", "welcome123", "admin", "admin123", "letmein", "changeme", "accretion", "accretion123", "inventory"]);

export const MIN_LENGTH = 10;
const STRONG_LENGTH = 14;

export interface PasswordCheck {
  id: "length" | "email" | "common";
  label: string;
  ok: boolean;
}

export function passwordChecks(next: string, email: string | null): PasswordCheck[] {
  const lower = next.toLowerCase();
  const local = email?.split("@")[0]?.toLowerCase() ?? "";
  const hasEmail = email !== null && next !== "" && (lower === email.toLowerCase() || (local.length >= 4 && lower.includes(local)));
  return [
    { id: "length", label: `At least ${MIN_LENGTH} characters`, ok: next.length >= MIN_LENGTH },
    { id: "email", label: "Not your email", ok: next !== "" && !hasEmail },
    { id: "common", label: "Not a common password", ok: next !== "" && !COMMON.has(lower) },
  ];
}

export type Strength = "weak" | "fair" | "strong";

export function passwordStrength(next: string, email: string | null): Strength {
  if (!passwordChecks(next, email).every((c) => c.ok)) return "weak";
  return next.length >= STRONG_LENGTH ? "strong" : "fair";
}

// ---- Personal information

export interface PersonalValues {
  firstName: string;
  lastName: string;
  phone: string;
  jobTitle: string;
}

export const personalOf = (p: Profile): PersonalValues => ({
  firstName: p.firstName,
  lastName: p.lastName,
  phone: p.phone ?? "",
  jobTitle: p.jobTitle ?? "",
});

export type PersonalErrors = Partial<Record<keyof PersonalValues, string>>;

export function validatePersonal(v: PersonalValues): PersonalErrors {
  const errors: PersonalErrors = {};
  if (v.firstName.trim() === "") errors.firstName = "Enter your first name.";
  if (v.lastName.trim() === "") errors.lastName = "Enter your last name.";
  const digits = v.phone.replace(/\D/g, "");
  if (v.phone.trim() !== "" && !/^[1-9]\d{7,14}$/.test(digits)) errors.phone = "Enter 10 digits, or the number with its country code.";
  return errors;
}

export const personalChanged = (a: PersonalValues, b: PersonalValues): boolean =>
  a.firstName.trim() !== b.firstName.trim() || a.lastName.trim() !== b.lastName.trim() || a.phone.replace(/\D/g, "") !== b.phone.replace(/\D/g, "") || a.jobTitle.trim() !== b.jobTitle.trim();

export function personalBody(v: PersonalValues): ProfileChanges {
  const phone = v.phone.replace(/\D/g, "");
  return { firstName: v.firstName.trim(), lastName: v.lastName.trim(), phone: phone === "" ? null : phone, jobTitle: v.jobTitle.trim() === "" ? null : v.jobTitle.trim() };
}

export const memberSince = (joinedAt: string): string =>
  new Date(joinedAt).toLocaleDateString("en-US", { month: "short", year: "numeric" });

// ---- Store settings, connected services and the owner's account actions

export interface StoreSettings {
  name: string;
  gstin: string | null;
  address: string | null;
  deadStockDays: number;
  serviceLevel: number;
}

export interface Services {
  mailbox: { configured: boolean; connected: boolean; lastCheckedAt: string | null; error: string | null; address: string | null };
}

export const STORE_KEY = ["store", "settings"] as const;
export const SERVICES_KEY = ["store", "services"] as const;

export const storeOptions = () => queryOptions({ queryKey: STORE_KEY, queryFn: () => getJson<StoreSettings>("/api/store") });
export const servicesOptions = () => queryOptions({ queryKey: SERVICES_KEY, queryFn: () => getJson<Services>("/api/store/services") });

export const saveStore = (body: StoreSettings): Promise<StoreSettings> => sendJson("/api/store", "PUT", body);

export const transferOwner = async (body: { userId: string; password: string }): Promise<void> => {
  await sendJson("/api/me/transfer-admin", "POST", body);
};

export const deleteMyAccount = async (): Promise<void> => {
  await sendJson("/api/me", "DELETE", { confirm: "DELETE" });
};

export const SERVICE_LEVELS = [90, 95, 97, 99] as const;

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export interface StoreValues {
  name: string;
  gstin: string;
  address: string;
  deadStockDays: string;
  serviceLevel: number;
}

export type StoreErrors = Partial<Record<"name" | "gstin" | "deadStockDays", string>>;

export const storeValuesOf = (s: StoreSettings): StoreValues => ({
  name: s.name,
  gstin: s.gstin ?? "",
  address: s.address ?? "",
  deadStockDays: String(s.deadStockDays),
  serviceLevel: s.serviceLevel,
});

export function validateStore(v: StoreValues): StoreErrors {
  const errors: StoreErrors = {};
  if (v.name.trim() === "") errors.name = "Enter the store name.";
  if (v.gstin.trim() !== "" && !GSTIN_RE.test(v.gstin.trim().toUpperCase())) errors.gstin = "GSTIN should be 15 characters, like 27ABCDE1234F1Z5.";
  const days = Number(v.deadStockDays);
  if (!/^\d{1,4}$/.test(v.deadStockDays.trim()) || days < 1 || days > 3650) errors.deadStockDays = "Use a whole number of days, from 1 to 3650.";
  return errors;
}

export const storeBody = (v: StoreValues): StoreSettings => ({
  name: v.name.trim(),
  gstin: v.gstin.trim() === "" ? null : v.gstin.trim().toUpperCase(),
  address: v.address.trim() === "" ? null : v.address.trim(),
  deadStockDays: Number(v.deadStockDays),
  serviceLevel: v.serviceLevel,
});

export const storeChanged = (a: StoreValues, b: StoreValues): boolean =>
  a.name.trim() !== b.name.trim() ||
  a.gstin.trim().toUpperCase() !== b.gstin.trim().toUpperCase() ||
  a.address.trim() !== b.address.trim() ||
  a.deadStockDays.trim() !== b.deadStockDays.trim() ||
  a.serviceLevel !== b.serviceLevel;

/**
 * Tells a scanner from fast typing: a scanner sends its characters a few milliseconds apart.
 * `times` are the moments (ms) each character arrived.
 */
export function isScannerBurst(times: number[]): boolean {
  const MIN_CHARS = 4;
  const MAX_GAP_MS = 60;
  if (times.length < MIN_CHARS) return false;
  return times.every((t, i) => i === 0 || t - (times[i - 1] ?? t) <= MAX_GAP_MS);
}
