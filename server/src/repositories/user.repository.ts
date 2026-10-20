import { isObjectIdOrHexString, type HydratedDocument } from "mongoose";

import { AppUser, type AppUserDoc } from "../models/AppUser.js";
import type { Role } from "../types/auth.types.js";
import type { NotifyKey } from "../types/profile.types.js";

export interface CreateUserInput {
  name: string;
  role: Role;
  waPhone: string;
  email?: string;
  passwordHash: string;
  active: boolean;
  supplierId?: string;
}

export async function findByPhoneWithPasswordHash(
  waPhone: string,
): Promise<HydratedDocument<AppUserDoc> | null> {
  return AppUser.findOne({ wa_phone: waPhone }).select("+password_hash");
}

export async function findByEmailWithPasswordHash(
  email: string,
): Promise<HydratedDocument<AppUserDoc> | null> {
  return AppUser.findOne({ email }).select("+password_hash");
}

export async function findByEmail(
  email: string,
): Promise<HydratedDocument<AppUserDoc> | null> {
  return AppUser.findOne({ email });
}

export async function createUser(
  input: CreateUserInput,
): Promise<HydratedDocument<AppUserDoc>> {
  return AppUser.create({
    name: input.name,
    role: input.role,
    wa_phone: input.waPhone,
    email: input.email,
    password_hash: input.passwordHash,
    active: input.active,
    supplier_id: input.supplierId,
  });
}

export async function findUserById(
  id: string,
): Promise<HydratedDocument<AppUserDoc> | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return AppUser.findById(id);
}

export async function listActiveByRole(
  role: Role,
): Promise<HydratedDocument<AppUserDoc>[]> {
  return AppUser.find({ role, active: true }).sort({ name: 1 });
}

// Active users in these roles who have not switched this alert off (a missing choice means on).
export async function idsWantingAlert(roles: Role[], key: NotifyKey, among?: string[]): Promise<string[]> {
  const rows = await AppUser.find(
    {
      role: { $in: roles },
      active: true,
      [`notify_in_app.${key}`]: { $ne: false },
      ...(among ? { _id: { $in: among.filter((id) => isObjectIdOrHexString(id)) } } : {}),
    },
    { _id: 1 },
  ).lean<{ _id: { toString(): string } }[]>();
  return rows.map((r) => r._id.toString());
}

export async function namesByIds(ids: string[]): Promise<Map<string, string>> {
  const valid = ids.filter((id) => isObjectIdOrHexString(id));
  if (valid.length === 0) return new Map();
  const rows = await AppUser.find({ _id: { $in: valid } }, { name: 1 }).lean<{ _id: { toString(): string }; name: string }[]>();
  return new Map(rows.map((r) => [r._id.toString(), r.name]));
}
