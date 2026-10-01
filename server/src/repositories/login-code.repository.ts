import type { HydratedDocument } from "mongoose";

import { LoginCode, type LoginCodeDoc } from "../models/LoginCode.js";

export const MAX_ATTEMPTS = 5;

export async function findCodeByEmail(
  email: string,
): Promise<HydratedDocument<LoginCodeDoc> | null> {
  return LoginCode.findOne({ email });
}

export async function replaceCode(
  email: string,
  codeHash: string,
  expiresAt: Date,
): Promise<void> {
  await LoginCode.findOneAndUpdate(
    { email },
    {
      $set: {
        code_hash: codeHash,
        attempts: 0,
        expires_at: expiresAt,
        created_at: new Date(),
      },
    },
    { upsert: true },
  );
}

export async function consumeAttempt(
  email: string,
): Promise<HydratedDocument<LoginCodeDoc> | null> {
  return LoginCode.findOneAndUpdate(
    { email, attempts: { $lt: MAX_ATTEMPTS }, expires_at: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { new: true },
  );
}

export async function deleteCode(email: string): Promise<boolean> {
  const res = await LoginCode.deleteOne({ email });
  return res.deletedCount === 1;
}
