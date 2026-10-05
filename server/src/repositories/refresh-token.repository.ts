import { Types, type HydratedDocument } from "mongoose";

import { RefreshToken, type RefreshTokenDoc } from "../models/RefreshToken.js";

export interface NewRefreshToken {
  tokenHash: string;
  userId: string;
  familyId: string;
  keepSignedIn: boolean;
  expiresAt: Date;
  userAgent?: string;
  ip?: string;
}

export async function insertRefreshToken(
  input: NewRefreshToken,
): Promise<void> {
  await RefreshToken.create({
    token_hash: input.tokenHash,
    user_id: input.userId,
    family_id: input.familyId,
    keep_signed_in: input.keepSignedIn,
    expires_at: input.expiresAt,
    user_agent: input.userAgent,
    ip: input.ip,
  });
}

export async function claimRefreshToken(
  tokenHash: string,
  now: Date,
): Promise<HydratedDocument<RefreshTokenDoc> | null> {
  return RefreshToken.findOneAndUpdate(
    {
      token_hash: tokenHash,
      used_at: null,
      revoked_at: null,
      expires_at: { $gt: now },
    },
    { $set: { used_at: now } },
    { new: true },
  );
}

export async function findRefreshToken(
  tokenHash: string,
): Promise<HydratedDocument<RefreshTokenDoc> | null> {
  return RefreshToken.findOne({ token_hash: tokenHash });
}

export async function revokeFamily(familyId: string, now: Date): Promise<void> {
  await RefreshToken.updateMany(
    { family_id: familyId, revoked_at: null },
    { $set: { revoked_at: now } },
  );
}

export async function revokeUserTokens(userId: string, now: Date): Promise<void> {
  await RefreshToken.updateMany(
    { user_id: userId, revoked_at: null },
    { $set: { revoked_at: now } },
  );
}

export interface SessionRow {
  familyId: string;
  userAgent: string | null;
  ip: string | null;
  signedInAt: Date;
  lastSeenAt: Date;
}

/** One row per signed-in device: the families with a token that is neither revoked nor expired. */
export async function listSessionRows(userId: string, now: Date): Promise<SessionRow[]> {
  const rows = await RefreshToken.aggregate<{
    _id: string;
    user_agent?: string;
    ip?: string;
    first: Date;
    last: Date;
  }>([
    { $match: { user_id: new Types.ObjectId(userId) } },
    { $sort: { created_at: 1 } },
    {
      $group: {
        _id: "$family_id",
        user_agent: { $last: "$user_agent" },
        ip: { $last: "$ip" },
        first: { $first: "$created_at" },
        last: { $last: "$created_at" },
        live: { $max: { $cond: [{ $and: [{ $eq: ["$revoked_at", null] }, { $gt: ["$expires_at", now] }] }, 1, 0] } },
      },
    },
    { $match: { live: 1 } },
    { $sort: { last: -1 } },
  ]);
  return rows.map((r) => ({
    familyId: r._id,
    userAgent: r.user_agent ?? null,
    ip: r.ip ?? null,
    signedInAt: r.first,
    lastSeenAt: r.last,
  }));
}

/** Only revokes a family that belongs to this user. */
export async function revokeUserFamily(userId: string, familyId: string, now: Date): Promise<number> {
  const res = await RefreshToken.updateMany(
    { user_id: userId, family_id: familyId, revoked_at: null },
    { $set: { revoked_at: now } },
  );
  return res.modifiedCount;
}

export async function revokeOtherFamilies(userId: string, keepFamilyId: string | undefined, now: Date): Promise<void> {
  await RefreshToken.updateMany(
    { user_id: userId, revoked_at: null, ...(keepFamilyId ? { family_id: { $ne: keepFamilyId } } : {}) },
    { $set: { revoked_at: now } },
  );
}
