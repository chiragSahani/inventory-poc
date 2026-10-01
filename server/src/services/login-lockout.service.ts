import { createHmac } from "node:crypto";

import { config } from "../lib/env.js";
import {
  chargeAttempt,
  clearAttempts,
  lockAttempts,
} from "../repositories/login-failure.repository.js";
import { AppError } from "../util/app-error.js";
import type { LoginInput } from "../types/auth.types.js";

const MAX_TRIES = 3;
const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 5 * 60 * 1000;
const LOCK_SECONDS = LOCK_MS / 1000;

const tooMany = (retryAfter: number): AppError =>
  new AppError(
    "RATE_LIMITED",
    429,
    "Too many tries. Please wait a few minutes and try again.",
    { retryAfter },
  );

export function lockoutKey(input: LoginInput): string {
  const raw =
    "email" in input
      ? `email:${input.email.toLowerCase()}`
      : `phone:${input.waPhone.replace(/\D/g, "")}`;
  return createHmac("sha256", config.JWT_SECRET).update(raw).digest("hex");
}

export async function beginAttempt(key: string): Promise<number> {
  const now = Date.now();
  const { count, lockedUntil } = await chargeAttempt(
    key,
    new Date(now),
    WINDOW_MS,
  );
  if (lockedUntil && lockedUntil.getTime() > now) {
    throw tooMany(Math.ceil((lockedUntil.getTime() - now) / 1000));
  }
  if (count > MAX_TRIES) throw tooMany(LOCK_SECONDS);
  return count;
}

export async function failAttempt(key: string, count: number): Promise<never> {
  if (count < MAX_TRIES) {
    throw new AppError("INVALID_CREDENTIALS", 401, "Wrong email or password.", {
      triesLeft: MAX_TRIES - count,
    });
  }
  await lockAttempts(key, new Date(Date.now() + LOCK_MS));
  throw tooMany(LOCK_SECONDS);
}

export async function succeedAttempt(key: string): Promise<void> {
  await clearAttempts(key);
}
