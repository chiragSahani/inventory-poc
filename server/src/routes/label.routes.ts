import { Router } from "express";

import { printLabelsController } from "../controllers/label.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { printLabelsSchema } from "../validators/label.validator.js";

export const labelsRouter = Router();

labelsRouter.use(requireAuth);

labelsRouter.post(
  "/",
  requireRole("admin", "manager", "store"),
  validate(printLabelsSchema, "body"),
  printLabelsController,
);
