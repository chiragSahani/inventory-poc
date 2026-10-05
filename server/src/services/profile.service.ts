import bcrypt from "bcryptjs";
import type { HydratedDocument } from "mongoose";

import { isCommonPassword } from "../lib/common-passwords.js";
import { describeDevice } from "../lib/user-agent.js";
import { joinName, phoneForStorage, PHONE_RE, splitName, toNotificationsDto, toProfileDto } from "../mappers/profile.mapper.js";
import { AppUser, type AppUserDoc } from "../models/AppUser.js";
import {
  listSessionRows,
  revokeOtherFamilies,
  revokeUserFamily,
} from "../repositories/refresh-token.repository.js";
import { deletePartImage, findPartImage, insertPartImage } from "../repositories/part-image.repository.js";
import { findByEmailWithPasswordHash, findUserById } from "../repositories/user.repository.js";
import type {
  NotificationsDto,
  NotifyKey,
  ProfileDto,
  SessionDto,
  UpdateProfileInput,
} from "../types/profile.types.js";
import { AppError } from "../util/app-error.js";

type UserDoc = HydratedDocument<AppUserDoc>;

const BCRYPT_COST = 10;
const MIN_PASSWORD = 10;

async function requireUser(id: string): Promise<UserDoc> {
  const user = await findUserById(id);
  if (!user || !user.active) throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
  return user;
}

const validation = (message: string): AppError => new AppError("VALIDATION_ERROR", 400, message);

async function signInFor(userId: string, sid: string | undefined): Promise<ProfileDto["signIn"]> {
  if (!sid) return null;
  const mine = (await listSessionRows(userId, new Date())).find((s) => s.familyId === sid);
  return mine ? { at: mine.signedInAt.toISOString(), device: describeDevice(mine.userAgent).label } : null;
}

export async function getProfile(userId: string, sid?: string): Promise<ProfileDto> {
  const user = await requireUser(userId);
  return toProfileDto(user, await signInFor(userId, sid));
}

function phoneUpdate(entered: string | null | undefined, user: UserDoc): { set?: string; unset?: true } {
  if (entered === undefined) return {};
  const stored = entered === null ? null : phoneForStorage(entered);
  if (stored === null) {
    // The phone is a way to sign in: don't take away the only one.
    if (!user.email) throw validation("Your phone number is how you sign in. Add an email first.");
    return { unset: true };
  }
  if (!PHONE_RE.test(stored)) throw validation("Enter a valid phone number: 10 digits, or with the country code.");
  return { set: stored };
}

function profileChanges(input: UpdateProfileInput, user: UserDoc): { $set: Record<string, unknown>; $unset: Record<string, 1> } {
  const $set: Record<string, unknown> = {};
  const $unset: Record<string, 1> = {};
  if (input.firstName !== undefined || input.lastName !== undefined) {
    const current = splitName(user.name);
    const first = input.firstName ?? user.first_name ?? current.first;
    const last = input.lastName ?? user.last_name ?? current.last;
    Object.assign($set, { first_name: first, last_name: last, name: joinName(first, last) });
  }
  const phone = phoneUpdate(input.phone, user);
  if (phone.set) $set.wa_phone = phone.set;
  if (phone.unset) $unset.wa_phone = 1;
  if (input.jobTitle !== undefined) {
    if (input.jobTitle === null || input.jobTitle === "") $unset.job_title = 1;
    else $set.job_title = input.jobTitle;
  }
  const p = input.preferences;
  if (p) {
    const map = { numberFormat: "number_format", scanMode: "scan_mode", sound: "sound", sidebar: "sidebar", density: "density" } as const;
    for (const [key, column] of Object.entries(map)) {
      const value = p[key as keyof typeof map];
      if (value !== undefined) $set[`preferences.${column}`] = value;
    }
  }
  return { $set, $unset };
}

export async function updateProfile(userId: string, input: UpdateProfileInput, sid?: string): Promise<ProfileDto> {
  const user = await requireUser(userId);
  const { $set, $unset } = profileChanges(input, user);
  try {
    await AppUser.updateOne({ _id: userId }, {
      ...(Object.keys($set).length > 0 ? { $set } : {}),
      ...(Object.keys($unset).length > 0 ? { $unset } : {}),
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new AppError("PHONE_TAKEN", 409, "Another person already uses that phone number.");
    throw err;
  }
  return getProfile(userId, sid);
}

/** The rules the screen shows as a checklist. Returns the first one the password breaks. */
export function passwordProblem(next: string, email: string | null | undefined): string | null {
  if (next.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  const lower = next.toLowerCase();
  const local = email?.split("@")[0]?.toLowerCase() ?? "";
  // A very short name would match almost any password, so only longer ones are checked.
  if (email && (lower === email.toLowerCase() || (local.length >= 4 && lower.includes(local)))) {
    return "Don't use your email in your password.";
  }
  if (isCommonPassword(next)) return "That password is too common. Pick one that is harder to guess.";
  return null;
}

export async function changePassword(userId: string, sid: string | undefined, current: string, next: string): Promise<void> {
  const found = await requireUser(userId);
  const withHash = found.email ? await findByEmailWithPasswordHash(found.email) : await AppUser.findById(userId).select("+password_hash");
  const ok = withHash?.password_hash ? await bcrypt.compare(current, withHash.password_hash) : false;
  if (!ok) throw new AppError("WRONG_PASSWORD", 400, "That isn't your current password.");
  const problem = passwordProblem(next, found.email);
  if (problem) throw validation(problem);
  if (next === current) throw validation("Pick a password you haven't used just now.");
  await AppUser.updateOne({ _id: userId }, { $set: { password_hash: await bcrypt.hash(next, BCRYPT_COST) } });
  await revokeOtherFamilies(userId, sid, new Date());
}

export async function getNotifications(userId: string): Promise<NotificationsDto> {
  return toNotificationsDto(await requireUser(userId));
}

export async function updateNotifications(
  userId: string,
  input: { inApp?: Partial<Record<NotifyKey, boolean>>; dailySummary?: NotificationsDto["dailySummary"] },
): Promise<NotificationsDto> {
  await requireUser(userId);
  const $set: Record<string, unknown> = {};
  for (const [key, on] of Object.entries(input.inApp ?? {})) $set[`notify_in_app.${key}`] = on;
  if (input.dailySummary !== undefined) $set.daily_summary = input.dailySummary;
  if (Object.keys($set).length > 0) await AppUser.updateOne({ _id: userId }, { $set });
  return getNotifications(userId);
}

export async function listSessions(userId: string, sid: string | undefined): Promise<SessionDto[]> {
  const rows = await listSessionRows(userId, new Date());
  return rows.map((r) => {
    const device = describeDevice(r.userAgent);
    return {
      id: r.familyId,
      device: device.label,
      kind: device.kind,
      ip: r.ip,
      signedInAt: r.signedInAt.toISOString(),
      lastActiveAt: r.lastSeenAt.toISOString(),
      current: r.familyId === sid,
    };
  });
}

export async function signOutSession(userId: string, sid: string | undefined, id: string): Promise<void> {
  if (id === sid) throw validation("This is the device you are using. Use Sign out in the menu.");
  const done = await revokeUserFamily(userId, id, new Date());
  if (done === 0) throw new AppError("NOT_FOUND", 404, "That device is not signed in any more.");
}

export async function signOutOthers(userId: string, sid: string | undefined): Promise<void> {
  await revokeOtherFamilies(userId, sid, new Date());
}

/** Replaces the photo. The old one is deleted once the new one is in place. */
export async function setAvatar(userId: string, file: { data: Buffer; type: string; name: string }): Promise<void> {
  const user = await requireUser(userId);
  const id = await insertPartImage(file);
  await AppUser.updateOne({ _id: userId }, { $set: { avatar_id: id } });
  if (user.avatar_id) await deletePartImage(String(user.avatar_id));
}

export async function removeAvatar(userId: string): Promise<void> {
  const user = await requireUser(userId);
  if (!user.avatar_id) return;
  await AppUser.updateOne({ _id: userId }, { $unset: { avatar_id: 1 } });
  await deletePartImage(String(user.avatar_id));
}

export async function getAvatar(userId: string): Promise<{ data: Buffer; type: string }> {
  const user = await requireUser(userId);
  const image = user.avatar_id ? await findPartImage(String(user.avatar_id)) : null;
  if (!image) throw new AppError("NOT_FOUND", 404, "You have no profile photo.");
  return { data: image.data, type: image.type };
}
