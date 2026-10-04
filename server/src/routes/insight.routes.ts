import { Router } from "express";

import {
  acceptReorderController,
  dashboardController,
  partHistoryController,
  partPurchasesController,
  partInsightController,
  runController,
  summaryController,
} from "../controllers/insight.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import { dashboardQuerySchema } from "../validators/insight.validator.js";

export const insightsRouter = Router();

insightsRouter.use(requireAuth);

insightsRouter.get("/summary", requireRole("admin", "manager"), summaryController);
insightsRouter.get("/dashboard", requireRole("admin", "manager"), validate(dashboardQuerySchema, "query"), dashboardController);
insightsRouter.get("/parts/:sku/history", requireRole("admin", "manager", "store"), partHistoryController);
insightsRouter.get("/parts/:sku/purchases", requireRole("admin", "manager", "store"), partPurchasesController);
insightsRouter.post("/run", requireRole("admin"), validate(emptyBodySchema, "body"), runController);
insightsRouter.get("/parts/:sku", requireRole("admin", "manager", "store"), partInsightController);
insightsRouter.post(
  "/parts/:sku/accept-reorder",
  requireRole("admin", "manager"),
  validate(emptyBodySchema, "body"),
  acceptReorderController,
);
