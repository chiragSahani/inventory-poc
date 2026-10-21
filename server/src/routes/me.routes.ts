import { Router } from "express";

import {
  changePasswordController,
  deleteAccountController,
  getAvatarController,
  getNotificationsController,
  getProfileController,
  listSessionsController,
  removeAvatarController,
  signOutOthersController,
  signOutSessionController,
  transferAdminController,
  updateNotificationsController,
  updateProfileController,
  uploadAvatarController,
} from "../controllers/profile.controller.js";
import { getPushKeyController, subscribePushController, unsubscribePushController } from "../controllers/push.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { uploadAvatar } from "../middleware/avatar-upload.middleware.js";
import { passwordChangeLimiter } from "../middleware/rate-limit.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import { pushSubscribeSchema, pushUnsubscribeSchema } from "../validators/push.validator.js";
import {
  changePasswordSchema,
  deleteAccountSchema,
  notificationsSchema,
  transferAdminSchema,
  updateProfileSchema,
} from "../validators/profile.validator.js";

export const meRouter = Router();

meRouter.use(requireAuth);

meRouter.get("/", getProfileController);
meRouter.patch("/", validate(updateProfileSchema, "body"), updateProfileController);
meRouter.post("/password", passwordChangeLimiter, validate(changePasswordSchema, "body"), changePasswordController);
meRouter.get("/avatar", getAvatarController);
meRouter.post("/avatar", uploadAvatar, uploadAvatarController);
meRouter.delete("/avatar", validate(emptyBodySchema, "body"), removeAvatarController);
meRouter.get("/notifications", getNotificationsController);
meRouter.patch("/notifications", validate(notificationsSchema, "body"), updateNotificationsController);
meRouter.get("/push", getPushKeyController);
meRouter.put("/push", validate(pushSubscribeSchema, "body"), subscribePushController);
meRouter.delete("/push", validate(pushUnsubscribeSchema, "body"), unsubscribePushController);
meRouter.get("/sessions", listSessionsController);
meRouter.delete("/sessions", validate(emptyBodySchema, "body"), signOutOthersController);
meRouter.delete("/sessions/:id", signOutSessionController);
meRouter.post("/transfer-admin", requireRole("admin"), validate(transferAdminSchema, "body"), transferAdminController);
meRouter.delete("/", validate(deleteAccountSchema, "body"), deleteAccountController);
