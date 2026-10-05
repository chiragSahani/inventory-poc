import { Router } from "express";

import {
  approveCountController,
  cancelCountController,
  countSummaryController,
  createCountController,
  exportCountController,
  finishCountController,
  getCountController,
  listCountsController,
  recordCountController,
  reopenCountController,
} from "../controllers/stock-count.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import { createCountSchema, recordCountSchema } from "../validators/stock-count.validator.js";

export const stockCountsRouter = Router();

const staff = requireRole("admin", "manager");
const counters = requireRole("admin", "manager", "store");

stockCountsRouter.use(requireAuth);

stockCountsRouter.get("/", counters, listCountsController);
stockCountsRouter.get("/summary", staff, countSummaryController);
stockCountsRouter.post("/", staff, validate(createCountSchema, "body"), createCountController);
stockCountsRouter.get("/:id", counters, getCountController);
stockCountsRouter.get("/:id/export.csv", staff, exportCountController);
stockCountsRouter.put("/:id/lines/:sku", counters, validate(recordCountSchema, "body"), recordCountController);
stockCountsRouter.post("/:id/finish", counters, validate(emptyBodySchema, "body"), finishCountController);
stockCountsRouter.post("/:id/reopen", staff, validate(emptyBodySchema, "body"), reopenCountController);
stockCountsRouter.post("/:id/cancel", staff, validate(emptyBodySchema, "body"), cancelCountController);
stockCountsRouter.post("/:id/approve", staff, validate(emptyBodySchema, "body"), approveCountController);
