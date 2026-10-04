import { Router } from "express";

import { labelsPrintedController, printLabelsController } from "../controllers/label.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { labelsPrintedSchema, printLabelsSchema } from "../validators/label.validator.js";

export const labelsRouter = Router();

labelsRouter.use(requireAuth);

labelsRouter.post(
  "/",
  requireRole("admin", "manager", "store"),
  validate(printLabelsSchema, "body"),
  printLabelsController,
);

labelsRouter.post(
  "/printed",
  requireRole("admin", "manager", "store"),
  validate(labelsPrintedSchema, "body"),
  labelsPrintedController,
);
