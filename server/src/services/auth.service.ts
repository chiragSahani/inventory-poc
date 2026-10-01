import bcrypt from "bcryptjs";
import type { HydratedDocument } from "mongoose";

import { signToken } from "../lib/jwt.js";
import type { AppUserDoc } from "../models/AppUser.js";
import {
  findByEmailWithPasswordHash,
  findByPhoneWithPasswordHash,
  findUserById,
} from "../repositories/user.repository.js";
import { AppError } from "../util/app-error.js";
import {
  beginAttempt,
  failAttempt,
  lockoutKey,
  succeedAttempt,
} from "./login-lockout.service.js";
import {
  issueRefreshToken,
  revokeByToken,
  revokeRefreshFamily,
  rotateRefreshToken,
  type IssuedRefresh,
} from "./refresh-token.service.js";
import type {
  IssuedSession,
  LoginInput,
  SessionUserDto,
} from "../types/auth.types.js";

const DUMMY_HASH = bcrypt.hashSync("dummy-password", 10);

const unauthorized = (): AppError =>
  new AppError("UNAUTHORIZED", 401, "Please log in again.");

async function sessionFor(
  user: HydratedDocument<AppUserDoc>,
  refresh: IssuedRefresh,
): Promise<IssuedSession> {
  const accessToken = await signToken(String(user._id), user.role);
  return {
    accessToken,
    user: { id: String(user._id), name: user.name, role: user.role },
    refresh: {
      token: refresh.token,
      expiresAt: refresh.expiresAt,
      keepSignedIn: refresh.keepSignedIn,
    },
  };
}

export async function issueSession(
  user: HydratedDocument<AppUserDoc>,
  keepSignedIn: boolean,
): Promise<IssuedSession> {
  const refresh = await issueRefreshToken(String(user._id), keepSignedIn);
  return sessionFor(user, refresh);
}

export async function login(input: LoginInput): Promise<IssuedSession> {
  const key = lockoutKey(input);
  const count = await beginAttempt(key);
  const user =
    "email" in input
      ? await findByEmailWithPasswordHash(input.email)
      : await findByPhoneWithPasswordHash(input.waPhone);
  const hash = user?.password_hash ?? DUMMY_HASH;
  const passwordOk = await bcrypt.compare(input.password, hash);

  if (!user || !user.active || !passwordOk) {
    return failAttempt(key, count);
  }

  await succeedAttempt(key);
  return issueSession(user, input.keepSignedIn ?? false);
}

export async function refreshSession(
  raw: string | null,
): Promise<IssuedSession> {
  if (!raw) throw unauthorized();
  const rotated = await rotateRefreshToken(raw);
  const user = await findUserById(rotated.userId);
  if (!user || !user.active) {
    await revokeRefreshFamily(rotated.familyId);
    throw unauthorized();
  }
  return sessionFor(user, rotated);
}

export async function logout(raw: string | null): Promise<void> {
  await revokeByToken(raw);
}

export async function getMe(sub: string): Promise<SessionUserDto> {
  const user = await findUserById(sub);
  if (!user || !user.active) throw unauthorized();
  return { id: String(user._id), name: user.name, role: user.role };
}
