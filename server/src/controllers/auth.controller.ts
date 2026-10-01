import type { NextFunction, Request, Response } from "express";

import {
  getMe,
  login,
  logout,
  refreshSession,
} from "../services/auth.service.js";
import { sendCode, verifyCode } from "../services/login-code.service.js";
import { AppError } from "../util/app-error.js";
import {
  clearRefreshCookie,
  readRefreshCookie,
  setRefreshCookie,
} from "../util/refresh-cookie.util.js";
import { sendOk } from "../util/response.util.js";
import type {
  IssuedSession,
  LoginInput,
  SendCodeInput,
  VerifyCodeInput,
} from "../types/auth.types.js";

function sendSession(res: Response, session: IssuedSession): void {
  const { refresh, accessToken, user } = session;
  const maxAge = refresh.keepSignedIn
    ? Math.max(
        0,
        Math.ceil((refresh.expiresAt.getTime() - Date.now()) / 1000),
      ) * 1000
    : undefined;
  setRefreshCookie(res, refresh.token, maxAge);
  sendOk(res, { accessToken, user });
}

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = res.locals.validated as LoginInput;
    sendSession(res, await login(input));
  } catch (err) {
    next(err);
  }
}

export async function sendCodeController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { email } = res.locals.validated as SendCodeInput;
    await sendCode(email);
    sendOk(res, { sent: true });
  } catch (err) {
    next(err);
  }
}

export async function verifyCodeController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { email, code, keepSignedIn } = res.locals
      .validated as VerifyCodeInput;
    sendSession(res, await verifyCode(email, code, keepSignedIn ?? false));
  } catch (err) {
    next(err);
  }
}

export async function refreshController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendSession(res, await refreshSession(readRefreshCookie(req)));
  } catch (err) {
    if (err instanceof AppError && err.status === 401) clearRefreshCookie(res);
    next(err);
  }
}

export async function logoutController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await logout(readRefreshCookie(req));
    clearRefreshCookie(res);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function meController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendOk(res, await getMe(req.user?.sub ?? ""));
  } catch (err) {
    next(err);
  }
}
