import type { NextFunction, Request, Response } from "express";

import { login } from "../services/auth.service.js";
import { sendCode, verifyCode } from "../services/login-code.service.js";
import { sendOk } from "../util/response.util.js";
import type {
  LoginInput,
  SendCodeInput,
  VerifyCodeInput,
} from "../types/auth.types.js";

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = res.locals.validated as LoginInput;
    const result = await login(input);
    sendOk(res, result);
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
    const { email, code } = res.locals.validated as VerifyCodeInput;
    const result = await verifyCode(email, code);
    sendOk(res, result);
  } catch (err) {
    next(err);
  }
}
