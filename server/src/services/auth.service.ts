import bcrypt from "bcryptjs";
import type { HydratedDocument } from "mongoose";

import { recordLogin, type LoginMethod } from "../lib/business-metrics.js";
import { signToken } from "../lib/jwt.js";
import { logger } from "../lib/logger.js";
import type { AppUserDoc } from "../models/AppUser.js";
import {
  findByEmailWithPasswordHash,
  findByPhoneWithPasswordHash,
  findUserById,
} from "../repositories/user.repository.js";
import { touchLastActive } from "../repositories/user-admin.repository.js";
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
  const accessToken = await signToken(String(user._id), user.role, refresh.familyId);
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
  await touchLastActive(String(user._id), new Date());
  return sessionFor(user, refresh);
}

export function reportLoginSuccess(
  user: HydratedDocument<AppUserDoc>,
  method: LoginMethod,
): void {
  recordLogin(method, "success");
  logger.info(
    {
      event: "auth.login.success",
      userId: String(user._id),
      role: user.role,
      method,
    },
    "auth.login.success",
  );
}

async function beginTrackedAttempt(key: string): Promise<number> {
  try {
    return await beginAttempt(key);
  } catch (err) {
    recordLogin("password", "locked");
    logger.debug({ event: "auth.login.blocked" }, "auth.login.blocked");
    throw err;
  }
}

export async function login(input: LoginInput): Promise<IssuedSession> {
  const key = lockoutKey(input);
  const count = await beginTrackedAttempt(key);
  const user =
    "email" in input
      ? await findByEmailWithPasswordHash(input.email)
      : await findByPhoneWithPasswordHash(input.waPhone);
  const hash = user?.password_hash ?? DUMMY_HASH;
  const passwordOk = await bcrypt.compare(input.password, hash);

  if (!user || !user.active || !passwordOk) {
    recordLogin("password", "failure");
    logger.info(
      { event: "auth.login.failure", method: "password", attempt: count },
      "auth.login.failure",
    );
    return failAttempt(key, count);
  }

  await succeedAttempt(key);
  const session = await issueSession(user, input.keepSignedIn ?? false);
  reportLoginSuccess(user, "password");
  return session;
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
  await touchLastActive(rotated.userId, new Date());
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
