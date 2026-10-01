import type { CookieOptions, Request, Response } from "express";

import { config } from "../lib/env.js";

export const REFRESH_COOKIE = "refresh_token";
const COOKIE_PATH = "/api/auth";
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function refreshCookieOptions(
  secure: boolean,
  maxAgeMs?: number,
): CookieOptions {
  return {
    path: COOKIE_PATH,
    httpOnly: true,
    sameSite: "lax",
    secure,
    ...(maxAgeMs === undefined ? {} : { maxAge: maxAgeMs }),
  };
}

const isProduction = (): boolean => config.NODE_ENV === "production";

export function setRefreshCookie(
  res: Response,
  token: string,
  maxAgeMs?: number,
): void {
  res.cookie(
    REFRESH_COOKIE,
    token,
    refreshCookieOptions(isProduction(), maxAgeMs),
  );
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, refreshCookieOptions(isProduction()));
}

export function readRefreshCookie(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  const prefix = `${REFRESH_COOKIE}=`;
  const part = header
    .split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(prefix));
  const value = part?.slice(prefix.length) ?? "";
  return TOKEN_RE.test(value) ? value : null;
}
