import { Router } from "express";

import {
  approveController,
  declineController,
  inboxController,
  lowStockController,
  movementsController,
  pendingRequestsController,
  summaryController,
  undoController,
} from "../controllers/dashboard.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import {
  declineSchema,
  inboxQuerySchema,
  limitQuerySchema,
  pendingRequestsQuerySchema,
} from "../validators/dashboard.validator.js";

// Mounted at the API root: every route names its full path and carries its own guard.
export const dashboardRouter = Router();

const guard = [requireAuth, requireRole("admin", "manager")];

dashboardRouter.get("/dashboard/summary", ...guard, summaryController);
dashboardRouter.get(
  "/requests",
  ...guard,
  validate(pendingRequestsQuerySchema, "query"),
  pendingRequestsController,
);
dashboardRouter.post(
  "/requests/:id/approve",
  ...guard,
  validate(emptyBodySchema, "body"),
  approveController,
);
dashboardRouter.post(
  "/requests/:id/decline",
  ...guard,
  validate(declineSchema, "body"),
  declineController,
);
dashboardRouter.post(
  "/requests/:id/undo",
  ...guard,
  validate(emptyBodySchema, "body"),
  undoController,
);
dashboardRouter.get(
  "/stock/low",
  ...guard,
  validate(limitQuerySchema, "query"),
  lowStockController,
);
dashboardRouter.get(
  "/movements",
  ...guard,
  validate(limitQuerySchema, "query"),
  movementsController,
);
dashboardRouter.get(
  "/invoices",
  ...guard,
  validate(inboxQuerySchema, "query"),
  inboxController,
);
