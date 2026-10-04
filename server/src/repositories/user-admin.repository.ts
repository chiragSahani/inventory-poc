import { isObjectIdOrHexString, type HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { AppUser, type AppUserDoc } from "../models/AppUser.js";
import type { DirectoryQuery } from "../types/user-admin.types.js";
import { escapeRegex } from "../util/regex.util.js";

type UserDoc = HydratedDocument<AppUserDoc>;

const SIGN_IN_ROLES = ["admin", "manager", "store"];

// The owner, managers and storekeepers: the people who sign in to run the store.
export async function listDirectory(query: DirectoryQuery): Promise<UserDoc[]> {
  const filter: Record<string, unknown> = { role: query.role ?? { $in: SIGN_IN_ROLES } };
  if (query.status === "active") filter.active = true;
  if (query.q) {
    const re = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ name: re }, { email: re }];
  }
  return AppUser.find(filter).sort({ name: 1, _id: 1 });
}

export async function countByRole(): Promise<Record<string, number>> {
  const rows = await AppUser.aggregate<{ _id: string; n: number }>([
    { $match: { role: { $in: SIGN_IN_ROLES } } },
    { $group: { _id: "$role", n: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((r) => [r._id, r.n]));
}

export async function insertInvitedUser(doc: {
  name: string;
  email: string;
  role: string;
  inviteHash: string;
  inviteExpiresAt: Date;
}): Promise<UserDoc> {
  return AppUser.create({
    name: doc.name,
    email: doc.email,
    role: doc.role,
    active: true,
    invite_hash: doc.inviteHash,
    invite_expires_at: doc.inviteExpiresAt,
  });
}

export async function deleteUserById(id: string): Promise<void> {
  await AppUser.deleteOne({ _id: id });
}

export async function setInvite(
  id: string,
  inviteHash: string,
  inviteExpiresAt: Date,
): Promise<void> {
  await AppUser.updateOne(
    { _id: id },
    { $set: { invite_hash: inviteHash, invite_expires_at: inviteExpiresAt } },
  );
}

export async function updateUserFields(
  id: string,
  set: { role?: string; active?: boolean },
  session?: DbSession,
): Promise<UserDoc | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return AppUser.findByIdAndUpdate(id, { $set: set }, { new: true, session });
}

export async function findByLiveInvite(
  inviteHash: string,
  now: Date,
): Promise<UserDoc | null> {
  return AppUser.findOne({
    invite_hash: inviteHash,
    invite_expires_at: { $gt: now },
    active: true,
  });
}

export async function setPasswordFromInvite(
  id: string,
  inviteHash: string,
  passwordHash: string,
): Promise<boolean> {
  const res = await AppUser.updateOne(
    { _id: id, invite_hash: inviteHash },
    {
      $set: { password_hash: passwordHash },
      $unset: { invite_hash: 1, invite_expires_at: 1 },
    },
  );
  return res.modifiedCount === 1;
}

export async function touchLastActive(id: string, at: Date): Promise<void> {
  await AppUser.updateOne({ _id: id }, { $set: { last_active_at: at } });
}
