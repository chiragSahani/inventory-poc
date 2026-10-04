import { Router } from "express";
import { z } from "zod";

import { mechanicsController } from "../controllers/scan.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";

export const usersRouter = Router();

// Only mechanics are listed: this feeds the "Issue to" picker, not a user directory.
const querySchema = z.object({ role: z.literal("mechanic") });

usersRouter.get(
  "/",
  requireAuth,
  requireRole("admin", "manager", "store"),
  validate(querySchema, "query"),
  mechanicsController,
);
