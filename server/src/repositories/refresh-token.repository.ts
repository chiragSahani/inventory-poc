import type { HydratedDocument } from "mongoose";

import { RefreshToken, type RefreshTokenDoc } from "../models/RefreshToken.js";

export interface NewRefreshToken {
  tokenHash: string;
  userId: string;
  familyId: string;
  keepSignedIn: boolean;
  expiresAt: Date;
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
