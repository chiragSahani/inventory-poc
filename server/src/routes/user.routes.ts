import { Router, type NextFunction, type Request, type Response } from "express";

import {
  inviteUserController,
  patchUserController,
  resendLinkController,
  usersIndexController,
} from "../controllers/user-admin.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import {
  directoryQuerySchema,
  inviteSchema,
  patchUserSchema,
  pickerQuerySchema,
} from "../validators/user-admin.validator.js";

export const usersRouter = Router();

const admin = requireRole("admin");
const directoryQuery = validate(directoryQuerySchema, "query");
const pickerQuery = validate(pickerQuerySchema, "query");

// The admin gets the user directory; other staff only the active mechanics for the "Issue to" picker.
function indexQuery(req: Request, res: Response, next: NextFunction): void {
  (req.user?.role === "admin" ? directoryQuery : pickerQuery)(req, res, next);
}

usersRouter.use(requireAuth);

usersRouter.get(
  "/",
  requireRole("admin", "manager", "store"),
  indexQuery,
  usersIndexController,
);
usersRouter.post("/invite", admin, validate(inviteSchema, "body"), inviteUserController);
usersRouter.post(
  "/:id/resend",
  admin,
  validate(emptyBodySchema, "body"),
  resendLinkController,
);
usersRouter.patch("/:id", admin, validate(patchUserSchema, "body"), patchUserController);
