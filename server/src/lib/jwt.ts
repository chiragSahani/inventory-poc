import { SignJWT, jwtVerify } from "jose";

import { config } from "./env.js";
import type { AuthUser, Role } from "../types/auth.types.js";

const secretKey = (): Uint8Array => new TextEncoder().encode(config.JWT_SECRET);

export async function signToken(sub: string, role: Role): Promise<string> {
  return new SignJWT({ role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(config.JWT_EXPIRES_IN)
    .sign(secretKey());
}

export async function verifyToken(token: string): Promise<AuthUser> {
  const { payload } = await jwtVerify(token, secretKey());
  return { sub: String(payload.sub), role: payload.role as Role };
}
