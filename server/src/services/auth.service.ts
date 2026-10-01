import bcrypt from "bcryptjs";
import type { HydratedDocument } from "mongoose";

import { signToken } from "../lib/jwt.js";
import type { AppUserDoc } from "../models/AppUser.js";
import {
  findByEmailWithPasswordHash,
  findByPhoneWithPasswordHash,
} from "../repositories/user.repository.js";
import { AppError } from "../util/app-error.js";
import type { LoginInput, LoginResultDto } from "../types/auth.types.js";

const DUMMY_HASH = bcrypt.hashSync("dummy-password", 10);

export async function buildSession(
  user: HydratedDocument<AppUserDoc>,
): Promise<LoginResultDto> {
  const token = await signToken(String(user._id), user.role);
  return { token, user: { name: user.name, role: user.role } };
}

export async function login(input: LoginInput): Promise<LoginResultDto> {
  const user =
    "email" in input
      ? await findByEmailWithPasswordHash(input.email)
      : await findByPhoneWithPasswordHash(input.waPhone);
  const hash = user?.password_hash ?? DUMMY_HASH;
  const passwordOk = await bcrypt.compare(input.password, hash);

  if (!user || !user.active || !passwordOk) {
    throw new AppError("INVALID_CREDENTIALS", 401, "Wrong email or password.");
  }

  return buildSession(user);
}
