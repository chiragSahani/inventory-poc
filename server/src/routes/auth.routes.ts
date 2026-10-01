import { Router } from "express";

import {
  loginController,
  sendCodeController,
  verifyCodeController,
} from "../controllers/auth.controller.js";
import {
  codeSendLimiter,
  codeVerifyLimiter,
  loginLimiter,
} from "../middleware/rate-limit.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  loginSchema,
  sendCodeSchema,
  verifyCodeSchema,
} from "../validators/auth.validator.js";

export const authRouter = Router();

authRouter.post(
  "/login",
  loginLimiter,
  validate(loginSchema, "body"),
  loginController,
);
authRouter.post(
  "/code/send",
  codeSendLimiter,
  validate(sendCodeSchema, "body"),
  sendCodeController,
);
authRouter.post(
  "/code/verify",
  codeVerifyLimiter,
  validate(verifyCodeSchema, "body"),
  verifyCodeController,
);
