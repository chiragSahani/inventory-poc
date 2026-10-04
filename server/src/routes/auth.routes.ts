import { Router } from "express";

import {
  loginController,
  logoutController,
  meController,
  refreshController,
  sendCodeController,
  verifyCodeController,
} from "../controllers/auth.controller.js";
import {
  codeSendLimiter,
  codeVerifyLimiter,
  inviteAcceptLimiter,
  loginLimiter,
  refreshLimiter,
} from "../middleware/rate-limit.middleware.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { acceptInviteController } from "../controllers/user-admin.controller.js";
import { acceptInviteSchema } from "../validators/user-admin.validator.js";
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
authRouter.post("/refresh", refreshLimiter, refreshController);
authRouter.post("/logout", logoutController);
authRouter.get("/me", requireAuth, meController);
authRouter.post(
  "/invite/accept",
  inviteAcceptLimiter,
  validate(acceptInviteSchema, "body"),
  acceptInviteController,
);
