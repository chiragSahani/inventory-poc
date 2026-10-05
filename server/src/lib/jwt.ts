import { SignJWT, jwtVerify } from "jose";

import { config } from "./env.js";
import type { AuthUser, Role } from "../types/auth.types.js";

const secretKey = (): Uint8Array => new TextEncoder().encode(config.JWT_SECRET);

/** `sid` is the session (refresh family) the token belongs to, so "This device" can be told apart in the sessions list. */
export async function signToken(sub: string, role: Role, sid?: string): Promise<string> {
  return new SignJWT({ role, ...(sid ? { sid } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(config.JWT_EXPIRES_IN)
    .sign(secretKey());
}

export async function verifyToken(token: string): Promise<AuthUser> {
  const { payload } = await jwtVerify(token, secretKey());
  return {
    sub: String(payload.sub),
    role: payload.role as Role,
    ...(typeof payload.sid === "string" ? { sid: payload.sid } : {}),
  };
}
