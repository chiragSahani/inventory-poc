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

export const NOTIFY_KEYS = [
  "request_created",
  "low_stock",
  "out_of_stock",
  "invoice_arrived",
  "po_overdue",
  "request_decided",
] as const;
export type NotifyKey = (typeof NOTIFY_KEYS)[number];

export interface ProfileDto {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string | null;
  /** The 10-digit number for an Indian one, otherwise the digits with the country code. */
  phone: string | null;
  jobTitle: string | null;
  role: string;
  joinedAt: string;
  hasAvatar: boolean;
  preferences: Preferences;
  /** Not built yet: always false. */
  twoStep: boolean;
  /** When this session started and from what, for "Last sign-in". */
  signIn: { at: string; device: string } | null;
}

export interface UpdateProfileInput {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  jobTitle?: string | null;
  preferences?: Partial<Preferences>;
}

export interface NotificationsDto {
  inApp: Record<NotifyKey, boolean>;
  dailySummary: DailySummary;
}

export interface SessionDto {
  id: string;
  device: string;
  kind: "desktop" | "mobile";
  ip: string | null;
  signedInAt: string;
  lastActiveAt: string;
  current: boolean;
}

export interface StoreSettings {
  name: string;
  gstin: string | null;
  address: string | null;
  deadStockDays: number;
  serviceLevel: number;
}
