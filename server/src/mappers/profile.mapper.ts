import type { HydratedDocument } from "mongoose";

import type { AppUserDoc } from "../models/AppUser.js";
import {
  NOTIFY_KEYS,
  type NotificationsDto,
  type Preferences,
  type ProfileDto,
} from "../types/profile.types.js";

/** The first word is the first name, the rest the last: how an older single `name` is split. */
export function splitName(name: string): { first: string; last: string } {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return { first, last: rest.join(" ") };
}

export function joinName(first: string, last: string): string {
  return `${first.trim()} ${last.trim()}`.trim();
}

/** 91 plus ten digits is shown as the ten digits; anything else as it is stored. */
export function phoneForScreen(stored: string | null | undefined): string | null {
  if (!stored) return null;
  return /^91\d{10}$/.test(stored) ? stored.slice(2) : stored;
}

/** Ten digits are an Indian number. Longer ones already carry their country code. */
export function phoneForStorage(entered: string): string | null {
  const digits = entered.replace(/\D/g, "");
  if (digits === "") return null;
  return digits.length === 10 ? `91${digits}` : digits;
}

export const PHONE_RE = /^[1-9]\d{7,14}$/;

export function toPreferences(user: HydratedDocument<AppUserDoc>): Preferences {
  const p = user.preferences;
  return {
    numberFormat: p?.number_format ?? "indian",
    scanMode: p?.scan_mode ?? "issue",
    sound: p?.sound ?? true,
    sidebar: p?.sidebar ?? "remember",
    density: p?.density ?? "comfortable",
  };
}

export function toProfileDto(
  user: HydratedDocument<AppUserDoc>,
  signIn: ProfileDto["signIn"],
): ProfileDto {
  const split = splitName(user.name);
  return {
    id: String(user._id),
    firstName: user.first_name ?? split.first,
    lastName: user.last_name ?? split.last,
    name: user.name,
    email: user.email ?? null,
    phone: phoneForScreen(user.wa_phone),
    jobTitle: user.job_title ?? null,
    role: user.role,
    joinedAt: user.created_at.toISOString(),
    hasAvatar: user.avatar_id != null,
    preferences: toPreferences(user),
    twoStep: false,
    signIn,
  };
}

export function toNotificationsDto(user: HydratedDocument<AppUserDoc>): NotificationsDto {
  const saved = user.notify_in_app;
  const inApp = Object.fromEntries(NOTIFY_KEYS.map((k) => [k, saved?.get(k) ?? true])) as NotificationsDto["inApp"];
  return { inApp, dailySummary: user.daily_summary ?? "off" };
}
