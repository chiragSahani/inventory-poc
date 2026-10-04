import { isObjectIdOrHexString, type HydratedDocument } from "mongoose";

import { AppUser, type AppUserDoc } from "../models/AppUser.js";
import type { Role } from "../types/auth.types.js";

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
