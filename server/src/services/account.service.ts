import bcrypt from "bcryptjs";

import { config } from "../lib/env.js";
import { AppUser } from "../models/AppUser.js";
import { findSettingValue, saveSettingValue } from "../repositories/setting.repository.js";
import { revokeOtherFamilies } from "../repositories/refresh-token.repository.js";
import { findUserById } from "../repositories/user.repository.js";
import type { StoreSettings } from "../types/profile.types.js";
import { AppError } from "../util/app-error.js";
import { mailboxStatus } from "./invoice.service.js";

const STORE_KEY = "store";
const DEFAULTS: StoreSettings = { name: "Accretion Industries", gstin: null, address: null, deadStockDays: 180, serviceLevel: 95 };

export async function getStoreSettings(): Promise<StoreSettings> {
  const saved = (await findSettingValue(STORE_KEY)) as Partial<StoreSettings> | undefined;
  return { ...DEFAULTS, ...saved };
}

export async function saveStoreSettings(input: {
  name: string;
  gstin?: string | null;
  address?: string | null;
  deadStockDays: number;
  serviceLevel: number;
}): Promise<StoreSettings> {
  const next: StoreSettings = {
    name: input.name,
    gstin: input.gstin ?? null,
    address: input.address ?? null,
    deadStockDays: input.deadStockDays,
    serviceLevel: input.serviceLevel,
  };
  await saveSettingValue(STORE_KEY, next);
  return next;
}

const activeAdmins = (): Promise<number> => AppUser.countDocuments({ role: "admin", active: true });

/** True when the account may be deleted: an owner can only leave once someone else is the owner. */
export async function canDeleteAccount(userId: string): Promise<boolean> {
  const user = await findUserById(userId);
  if (!user) return false;
  return user.role !== "admin" || (await activeAdmins()) > 1;
}

/**
 * Removes the person's access. The row stays, so their past approvals and stock movements keep their name;
 * it just cannot sign in again and every session ends.
 */
export async function deleteAccount(userId: string): Promise<void> {
  if (!(await canDeleteAccount(userId))) {
    throw new AppError("LAST_ADMIN", 409, "You are the only owner. Transfer the owner role to someone first.");
  }
  await AppUser.updateOne({ _id: userId }, { $set: { active: false }, $unset: { password_hash: 1 } });
  await revokeOtherFamilies(userId, undefined, new Date());
}

/** The owner hands the role to an active manager and becomes a manager. Needs the owner's password. */
export async function transferAdmin(ownerId: string, targetId: string, password: string): Promise<void> {
  const owner = await AppUser.findById(ownerId).select("+password_hash");
  const ok = owner?.password_hash ? await bcrypt.compare(password, owner.password_hash) : false;
  if (!ok) throw new AppError("WRONG_PASSWORD", 400, "That isn't your password.");
  const target = await findUserById(targetId);
  if (!target || !target.active || target.role !== "manager" || targetId === ownerId) {
    throw new AppError("VALIDATION_ERROR", 400, "Pick an active manager to hand the owner role to.");
  }
  await AppUser.updateOne({ _id: targetId }, { $set: { role: "admin" } });
  await AppUser.updateOne({ _id: ownerId }, { $set: { role: "manager" } });
  await revokeOtherFamilies(targetId, undefined, new Date());
  await revokeOtherFamilies(ownerId, undefined, new Date());
}

export interface ServicesDto {
  mailbox: { configured: boolean; connected: boolean; lastCheckedAt: string | null; error: string | null; address: string | null };
}

/** What the store is connected to. The mailbox is set up on the server, so this reports it and cannot change it. */
export async function getServices(): Promise<ServicesDto> {
  const mailbox = await mailboxStatus();
  return { mailbox: { ...mailbox, address: mailbox.configured ? (config.MAILBOX_USER ?? null) : null } };
}
