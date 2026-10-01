import { createHash, randomBytes, randomUUID } from "node:crypto";

import { logger } from "../lib/logger.js";
import {
  claimRefreshToken,
  findRefreshToken,
  insertRefreshToken,
  revokeFamily,
} from "../repositories/refresh-token.repository.js";
import { AppError } from "../util/app-error.js";

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_MS = 12 * 60 * 60 * 1000;
const GRACE_MS = 10 * 1000;

export interface IssuedRefresh {
  token: string;
  expiresAt: Date;
  keepSignedIn: boolean;
}

export interface RotatedRefresh extends IssuedRefresh {
  userId: string;
  familyId: string;
}

const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

const unauthorized = (): AppError =>
  new AppError("UNAUTHORIZED", 401, "Please log in again.");

async function insertChild(
  userId: string,
  familyId: string,
  keepSignedIn: boolean,
  expiresAt: Date,
): Promise<RotatedRefresh> {
  const token = randomBytes(32).toString("base64url");
  await insertRefreshToken({
    tokenHash: hashToken(token),
    userId,
    familyId,
    keepSignedIn,
    expiresAt,
  });
  return { token, expiresAt, keepSignedIn, userId, familyId };
}

export async function issueRefreshToken(
  userId: string,
  keepSignedIn: boolean,
): Promise<IssuedRefresh> {
  const lifetime = keepSignedIn ? KEEP_MS : SESSION_MS;
  const expiresAt = new Date(Date.now() + lifetime);
  const { token } = await insertChild(
    userId,
    randomUUID(),
    keepSignedIn,
    expiresAt,
  );
  return { token, expiresAt, keepSignedIn };
}

async function insertChildUnlessRevoked(
  parentHash: string,
  userId: string,
  familyId: string,
  keepSignedIn: boolean,
  expiresAt: Date,
): Promise<RotatedRefresh> {
  const child = await insertChild(userId, familyId, keepSignedIn, expiresAt);
  const parent = await findRefreshToken(parentHash);
  if (!parent || parent.revoked_at) {
    await revokeFamily(familyId, new Date());
    throw unauthorized();
  }
  return child;
}

export async function rotateRefreshToken(raw: string): Promise<RotatedRefresh> {
  const hash = hashToken(raw);
  const now = new Date();
  const claimed = await claimRefreshToken(hash, now);
  if (claimed) {
    return insertChildUnlessRevoked(
      hash,
      String(claimed.user_id),
      claimed.family_id,
      claimed.keep_signed_in,
      claimed.expires_at,
    );
  }

  const row = await findRefreshToken(hash);
  if (!row || row.revoked_at || row.expires_at <= now || !row.used_at) {
    throw unauthorized();
  }
  if (now.getTime() - row.used_at.getTime() <= GRACE_MS) {
    return insertChildUnlessRevoked(
      hash,
      String(row.user_id),
      row.family_id,
      row.keep_signed_in,
      row.expires_at,
    );
  }

  await revokeFamily(row.family_id, now);
  logger.warn(
    { familyId: row.family_id, userId: String(row.user_id) },
    "Refresh token reuse detected",
  );
  throw unauthorized();
}

export async function revokeRefreshFamily(familyId: string): Promise<void> {
  await revokeFamily(familyId, new Date());
}

export async function revokeByToken(raw: string | null): Promise<void> {
  if (!raw) return;
  const row = await findRefreshToken(hashToken(raw));
  if (row) await revokeFamily(row.family_id, new Date());
}
