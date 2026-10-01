import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import { config } from "../lib/env.js";
import { sendMail } from "../lib/mailer.js";
import {
  consumeAttempt,
  deleteCode,
  findCodeByEmail,
  replaceCode,
} from "../repositories/login-code.repository.js";
import { findByEmail } from "../repositories/user.repository.js";
import { AppError } from "../util/app-error.js";
import { issueSession } from "./auth.service.js";
import type { IssuedSession } from "../types/auth.types.js";

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_GAP_MS = 30 * 1000;

const hashCode = (code: string): Buffer =>
  createHmac("sha256", config.JWT_SECRET).update(code).digest();

const invalidCode = (): AppError =>
  new AppError("INVALID_CODE", 401, "That code isn't right. Try again.");

export async function sendCode(email: string): Promise<void> {
  const user = await findByEmail(email);
  if (!user || !user.active) return;

  const existing = await findCodeByEmail(email);
  const now = Date.now();
  if (
    existing &&
    existing.expires_at.getTime() > now &&
    now - existing.created_at.getTime() < RESEND_GAP_MS
  ) {
    return;
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await replaceCode(
    email,
    hashCode(code).toString("hex"),
    new Date(now + CODE_TTL_MS),
  );
  await sendMail({
    to: email,
    subject: "Your sign-in code",
    text: `Your code is ${code}. It works for 10 minutes. If you didn't ask for it, you can ignore this email.`,
  });
}

export async function verifyCode(
  email: string,
  code: string,
  keepSignedIn: boolean,
): Promise<IssuedSession> {
  const stored = await consumeAttempt(email);
  if (!stored) throw invalidCode();

  const expected = Buffer.from(stored.code_hash, "hex");
  if (!timingSafeEqual(expected, hashCode(code))) throw invalidCode();

  if (!(await deleteCode(email))) throw invalidCode();

  const user = await findByEmail(email);
  if (!user || !user.active) throw invalidCode();

  return issueSession(user, keepSignedIn);
}
